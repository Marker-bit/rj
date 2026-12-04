// In-memory rate limiter. This state is per-process, so it works for a single
// container: if the app ever scales horizontally, replace the Map with a
// shared store (Redis/Upstash) while keeping this API.

type Entry = { count: number; limit: number; resetAt: number };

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

function evictNonBlockedOverflow(): boolean {
  for (const [key, entry] of buckets) {
    if (buckets.size < MAX_BUCKETS) {
      return true;
    }
    if (entry.count < entry.limit) {
      buckets.delete(key);
    }
  }
  return buckets.size < MAX_BUCKETS;
}

function hasTrustedProxy(): boolean {
  return (
    process.env.TRUST_PROXY === "true" ||
    process.env.VERCEL === "1" ||
    Boolean(process.env.RAILWAY_ENVIRONMENT)
  );
}

/**
 * Returns a verified client IP when deployed behind a trusted proxy boundary
 * (`TRUST_CF_CONNECTING_IP=true`, `TRUST_PROXY=true`, `VERCEL=1`, or
 * `RAILWAY_ENVIRONMENT`), or `null` when the client address is unavailable
 * (e.g. direct Docker deployments without a reverse proxy).
 */
export function getClientIp(headers: Headers): string | null {
  if (process.env.TRUST_CF_CONNECTING_IP === "true") {
    const cfIp = headers.get("cf-connecting-ip")?.trim();
    if (cfIp) {
      return cfIp;
    }
  }
  if (!hasTrustedProxy()) {
    return null;
  }
  const realIp = headers.get("x-real-ip")?.trim();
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
  return null;
}

export type RateLimitWindow = { limit: number; windowMs: number };

export type ClientRateLimitPolicy = {
  /** Tight per-IP limit used when a verified client address is available. */
  perIp: RateLimitWindow;
  /**
   * Separate process-wide ceiling used when no verified client address is
   * available (for example, direct Docker deployments without a trusted proxy),
   * preventing a single per-IP quota from throttling all users together.
   */
  unidentified: RateLimitWindow;
};

export function isRateLimited(
  key: string,
  { limit }: { limit: number },
  now: number = Date.now(),
): { ok: boolean; retryAfterMs: number } {
  const entry = buckets.get(key);
  if (!entry || entry.resetAt <= now) {
    return { ok: true, retryAfterMs: 0 };
  }
  if (entry.count >= limit) {
    return { ok: false, retryAfterMs: entry.resetAt - now };
  }
  return { ok: true, retryAfterMs: 0 };
}

export function isClientRateLimited(
  namespace: string,
  ip: string | null,
  policy: ClientRateLimitPolicy,
  now: number = Date.now(),
): { ok: boolean; retryAfterMs: number } {
  if (ip !== null) {
    return isRateLimited(`${namespace}:ip:${ip}`, policy.perIp, now);
  }
  return isRateLimited(`${namespace}:unidentified`, policy.unidentified, now);
}

export function checkClientRateLimit(
  namespace: string,
  ip: string | null,
  policy: ClientRateLimitPolicy,
  now: number = Date.now(),
): { ok: boolean; retryAfterMs: number } {
  if (ip !== null) {
    return checkRateLimit(`${namespace}:ip:${ip}`, policy.perIp, now);
  }
  return checkRateLimit(`${namespace}:unidentified`, policy.unidentified, now);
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
      if (buckets.size >= MAX_BUCKETS && !evictNonBlockedOverflow()) {
        // Every slot holds an active blocked bucket; fail closed so flooding
        // cannot evict active lockouts.
        return { ok: false, retryAfterMs: windowMs };
      }
    }
    buckets.set(key, { count: 1, limit, resetAt: now + windowMs });
    return { ok: true, retryAfterMs: 0 };
  }
  entry.count += 1;
  entry.limit = limit;
  if (entry.count > limit) {
    return { ok: false, retryAfterMs: entry.resetAt - now };
  }
  return { ok: true, retryAfterMs: 0 };
}

export function clearRateLimit(key: string) {
  buckets.delete(key);
}

export function resetRateLimitBucketsForTest() {
  buckets.clear();
  lastPrunedAt = 0;
}

export function getRateLimitBucketCountForTest() {
  return buckets.size;
}
