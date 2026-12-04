// In-memory rate limiter. This state is per-process, so it works for a single
// container: if the app ever scales horizontally, replace the Map with a
// shared store (Redis/Upstash) while keeping this API.

type Entry = { count: number; resetAt: number };

const buckets = new Map<string, Entry>();
const MAX_BUCKETS = 10_000;
const PRUNE_INTERVAL_MS = 60_000;
let lastPrunedAt = 0;

function pruneExpired(now: number) {
  for (const [key, entry] of buckets) {
    if (entry.resetAt <= now) {
      buckets.delete(key);
    }
  }
  lastPrunedAt = now;
}

function evictOverflow() {
  while (buckets.size >= MAX_BUCKETS) {
    const oldestKey = buckets.keys().next().value;
    if (oldestKey === undefined) break;
    buckets.delete(oldestKey);
  }
}

export function getClientIp(headers: Headers): string {
  const realIp =
    headers.get("cf-connecting-ip")?.trim() || headers.get("x-real-ip")?.trim();
  if (realIp) {
    return realIp;
  }
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    if (parts.length > 0) {
      return parts[parts.length - 1];
    }
  }
  return "unknown";
}

export function checkRateLimit(
  key: string,
  { limit, windowMs }: { limit: number; windowMs: number },
  now: number = Date.now(),
): { ok: boolean; retryAfterMs: number } {
  const entry = buckets.get(key);
  if (!entry || entry.resetAt <= now) {
    if (entry) {
      buckets.delete(key);
    }
    if (buckets.size >= MAX_BUCKETS) {
      if (now - lastPrunedAt >= PRUNE_INTERVAL_MS) {
        pruneExpired(now);
      }
      if (buckets.size >= MAX_BUCKETS) {
        evictOverflow();
      }
    }
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, retryAfterMs: 0 };
  }
  entry.count += 1;
  if (entry.count > limit) {
    return { ok: false, retryAfterMs: entry.resetAt - now };
  }
  return { ok: true, retryAfterMs: 0 };
}

export function resetRateLimitBucketsForTest() {
  buckets.clear();
  lastPrunedAt = 0;
}

export function getRateLimitBucketCountForTest() {
  return buckets.size;
}
