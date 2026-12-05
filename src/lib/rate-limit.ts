// In-memory rate limiter. This state is per-process, so it works for a single
// container: if the app ever scales horizontally, replace the Map with a
// shared store (Redis/Upstash) while keeping this API.

type Entry = {
  /** Committed attempts in the current window. */
  count: number;
  /** Active in-flight reservations that must survive eviction and rollover. */
  pending: number;
  limit: number;
  resetAt: number;
};

const buckets = new Map<string, Entry>();
const MAX_BUCKETS = 10_000;
const PRUNE_INTERVAL_MS = 60_000;
let lastPrunedAt = 0;

function pruneExpired(now: number) {
  for (const [key, entry] of buckets) {
    if (entry.pending === 0 && entry.resetAt <= now) {
      buckets.delete(key);
    }
  }
  lastPrunedAt = now;
}

function countMissingKeys(keys: ReadonlySet<string>): number {
  let missing = 0;
  for (const key of keys) {
    if (!buckets.has(key)) {
      missing += 1;
    }
  }
  return missing;
}

/**
 * Ensures `buckets` can insert every currently-missing key in `keys` without
 * exceeding `MAX_BUCKETS`. Selection is two-phase so a rejected call never
 * erases any live unrelated bucket. Active lockouts, in-flight reservations
 * (`pending > 0`), and requested keys are never evicted.
 */
function ensureCapacityForKeys(
  keys: ReadonlySet<string>,
  now: number,
): boolean {
  let missing = countMissingKeys(keys);
  if (missing === 0 || buckets.size + missing <= MAX_BUCKETS) {
    return true;
  }

  if (now - lastPrunedAt >= PRUNE_INTERVAL_MS) {
    pruneExpired(now);
    missing = countMissingKeys(keys);
    if (missing === 0 || buckets.size + missing <= MAX_BUCKETS) {
      return true;
    }
  }

  const evictNeeded = buckets.size + missing - MAX_BUCKETS;
  const expiredVictims: string[] = [];
  const liveVictims: string[] = [];

  for (const [key, entry] of buckets) {
    if (expiredVictims.length >= evictNeeded) {
      break;
    }
    if (keys.has(key) || entry.pending > 0) {
      continue;
    }
    if (entry.resetAt <= now) {
      expiredVictims.push(key);
    } else if (
      entry.count < entry.limit &&
      expiredVictims.length + liveVictims.length < evictNeeded
    ) {
      liveVictims.push(key);
    }
  }

  if (expiredVictims.length + liveVictims.length < evictNeeded) {
    return false;
  }

  let remaining = evictNeeded;
  for (const key of expiredVictims) {
    if (remaining <= 0) break;
    buckets.delete(key);
    remaining -= 1;
  }
  for (const key of liveVictims) {
    if (remaining <= 0) break;
    buckets.delete(key);
    remaining -= 1;
  }
  return true;
}

function hasTrustedProxy(): boolean {
  return (
    process.env.TRUST_PROXY === "true" ||
    process.env.VERCEL === "1" ||
    Boolean(process.env.RAILWAY_ENVIRONMENT)
  );
}

const TRUSTED_PROXY_HEADERS = new Set([
  "x-forwarded-for",
  "x-real-ip",
  "cf-connecting-ip",
  "fly-client-ip",
  "true-client-ip",
]);

function getConfiguredProxyHeader(): string | null {
  const configured = process.env.TRUSTED_PROXY_HEADER?.trim().toLowerCase();
  if (!configured) {
    return "x-forwarded-for";
  }
  return TRUSTED_PROXY_HEADERS.has(configured) ? configured : null;
}

/**
 * Returns a verified client IP when deployed behind a trusted proxy boundary
 * (`TRUST_CF_CONNECTING_IP=true`, `TRUST_PROXY=true`, `VERCEL=1`, or
 * `RAILWAY_ENVIRONMENT`), or `null` when the client address is unavailable
 * (e.g. direct Docker deployments without a reverse proxy).
 *
 * When `TRUST_PROXY=true`, reads only the single explicitly configured header
 * (`TRUSTED_PROXY_HEADER`, defaulting to the rightmost `x-forwarded-for` entry)
 * so proxies that pass through `x-real-ip` (such as Caddy by default) cannot be
 * bypassed by a caller-supplied header.
 */
export function getClientIp(headers: Headers): string | null {
  if (process.env.TRUST_CF_CONNECTING_IP === "true") {
    const cfIp = headers.get("cf-connecting-ip")?.trim();
    return cfIp || null;
  }
  if (!hasTrustedProxy()) {
    return null;
  }
  const headerName = getConfiguredProxyHeader();
  if (!headerName) {
    return null;
  }
  if (headerName === "x-forwarded-for") {
    const forwarded = headers.get("x-forwarded-for");
    if (!forwarded) {
      return null;
    }
    const parts = forwarded
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    return parts.length > 0 ? parts[parts.length - 1] : null;
  }
  const value = headers.get(headerName)?.trim();
  return value || null;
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

export type RateLimitSpec = {
  key: string;
  limit: number;
  windowMs: number;
};

export type RateLimitReservation =
  | {
      ok: false;
      retryAfterMs: number;
    }
  | {
      ok: true;
      /** Converts this request's pending reservations into committed failures. */
      commitFailure: (now?: number) => void;
      /**
       * Releases this request's pending reservations without recording a
       * failure, and optionally clears prior committed counts (`count = 0`) on
       * the specified keys while preserving other concurrent requests' pending
       * reservations.
       */
      release: (clearCompletedKeys?: string[], now?: number) => void;
    };

export function getClientRateLimitSpec(
  namespace: string,
  ip: string | null,
  policy: ClientRateLimitPolicy,
): RateLimitSpec {
  if (ip !== null) {
    return { key: `${namespace}:ip:${ip}`, ...policy.perIp };
  }
  return { key: `${namespace}:unidentified`, ...policy.unidentified };
}

export function checkClientRateLimit(
  namespace: string,
  ip: string | null,
  policy: ClientRateLimitPolicy,
  now: number = Date.now(),
): { ok: boolean; retryAfterMs: number; resetAt: number } {
  const spec = getClientRateLimitSpec(namespace, ip, policy);
  return checkRateLimit(spec.key, spec, now);
}

/**
 * Atomically reserves capacity across all `specs` before async work runs.
 * Either every bucket reserves a `pending` slot (protected from eviction and
 * preserved across window rollover), or no live bucket is mutated and
 * `{ ok: false }` is returned.
 */
export function acquireRateLimitBatch(
  specs: RateLimitSpec[],
  now: number = Date.now(),
): RateLimitReservation {
  let maxWindowMs = 0;
  const seenKeys = new Set<string>();
  const uniqueSpecs: RateLimitSpec[] = [];

  for (const spec of specs) {
    if (seenKeys.has(spec.key)) {
      continue;
    }
    seenKeys.add(spec.key);
    uniqueSpecs.push(spec);
    maxWindowMs = Math.max(maxWindowMs, spec.windowMs);

    const entry = buckets.get(spec.key);
    if (entry) {
      const activeCount = entry.resetAt > now ? entry.count : 0;
      if (activeCount + entry.pending >= spec.limit) {
        return {
          ok: false,
          retryAfterMs:
            entry.resetAt > now ? entry.resetAt - now : spec.windowMs,
        };
      }
    }
  }

  if (!ensureCapacityForKeys(seenKeys, now)) {
    return { ok: false, retryAfterMs: maxWindowMs };
  }

  const reserved: Array<{ key: string; windowMs: number; limit: number }> = [];
  for (const spec of uniqueSpecs) {
    const existing = buckets.get(spec.key);
    if (!existing) {
      buckets.set(spec.key, {
        count: 0,
        pending: 1,
        limit: spec.limit,
        resetAt: now + spec.windowMs,
      });
    } else if (existing.resetAt <= now) {
      // Roll over the window while preserving any in-flight `pending` slots.
      existing.count = 0;
      existing.limit = spec.limit;
      existing.resetAt = now + spec.windowMs;
      existing.pending += 1;
    } else {
      existing.limit = spec.limit;
      existing.pending += 1;
    }
    reserved.push({
      key: spec.key,
      windowMs: spec.windowMs,
      limit: spec.limit,
    });
  }

  let settled = false;

  const commitFailure = (settleNow: number = Date.now()) => {
    if (settled) {
      return;
    }
    settled = true;
    for (const { key, windowMs, limit } of reserved) {
      const entry = buckets.get(key);
      if (!entry) {
        continue;
      }
      entry.pending = Math.max(0, entry.pending - 1);
      if (entry.resetAt <= settleNow) {
        entry.count = 1;
        entry.limit = limit;
        entry.resetAt = settleNow + windowMs;
      } else {
        entry.count += 1;
      }
    }
  };

  const release = (
    clearCompletedKeys?: string[],
    settleNow: number = Date.now(),
  ) => {
    if (settled) {
      return;
    }
    settled = true;
    const clearSet = clearCompletedKeys ? new Set(clearCompletedKeys) : null;
    for (const { key } of reserved) {
      const entry = buckets.get(key);
      if (!entry) {
        continue;
      }
      entry.pending = Math.max(0, entry.pending - 1);
      if (clearSet?.has(key)) {
        entry.count = 0;
      }
      if (
        entry.pending === 0 &&
        (entry.count === 0 || entry.resetAt <= settleNow)
      ) {
        buckets.delete(key);
      }
    }
  };

  return { ok: true, commitFailure, release };
}

export function checkRateLimit(
  key: string,
  { limit, windowMs }: { limit: number; windowMs: number },
  now: number = Date.now(),
): { ok: boolean; retryAfterMs: number; resetAt: number } {
  const existing = buckets.get(key);
  if (existing) {
    const activeCount = existing.resetAt > now ? existing.count : 0;
    if (activeCount + existing.pending >= limit) {
      const resetAt =
        existing.resetAt > now ? existing.resetAt : now + windowMs;
      return {
        ok: false,
        retryAfterMs: resetAt - now,
        resetAt,
      };
    }
    if (existing.resetAt <= now) {
      // Roll over the window while preserving any in-flight `pending` slots.
      existing.count = 1;
      existing.limit = limit;
      existing.resetAt = now + windowMs;
      return { ok: true, retryAfterMs: 0, resetAt: existing.resetAt };
    }
    existing.limit = limit;
    existing.count += 1;
    return { ok: true, retryAfterMs: 0, resetAt: existing.resetAt };
  }

  if (!ensureCapacityForKeys(new Set([key]), now)) {
    // Every slot holds an active lockout or in-flight reservation; fail closed
    // so flooding cannot evict active lockouts.
    return { ok: false, retryAfterMs: windowMs, resetAt: now + windowMs };
  }
  const resetAt = now + windowMs;
  buckets.set(key, { count: 1, pending: 0, limit, resetAt });
  return { ok: true, retryAfterMs: 0, resetAt };
}

export function clearRateLimit(key: string) {
  const entry = buckets.get(key);
  if (!entry) {
    return;
  }
  if (entry.pending > 0) {
    entry.count = 0;
  } else {
    buckets.delete(key);
  }
}

export function resetRateLimitBucketsForTest() {
  buckets.clear();
  lastPrunedAt = 0;
}

export function getRateLimitBucketCountForTest() {
  return buckets.size;
}
