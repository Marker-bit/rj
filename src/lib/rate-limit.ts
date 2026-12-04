// In-memory rate limiter. This state is per-process, so it works for a single
// container: if the app ever scales horizontally, replace the Map with a
// shared store (Redis/Upstash) while keeping this API.

type Entry = {
  /** Committed attempts in this window. */
  count: number;
  /** Active in-flight reservations that must not be evicted or cleared. */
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
    if (entry.resetAt <= now) {
      buckets.delete(key);
    }
  }
  lastPrunedAt = now;
}

/**
 * Evicts only idle, non-blocked buckets (`pending === 0 && count < limit`)
 * until `buckets.size <= maxSize`. Active lockouts and in-flight reservations
 * are never evicted.
 */
function evictNonBlockedOverflow(
  maxSize: number,
  protectedKeys?: ReadonlySet<string>,
): boolean {
  for (const [key, entry] of buckets) {
    if (buckets.size <= maxSize) {
      return true;
    }
    if (
      !protectedKeys?.has(key) &&
      entry.pending === 0 &&
      entry.count < entry.limit
    ) {
      buckets.delete(key);
    }
  }
  return buckets.size <= maxSize;
}

function ensureCapacity(
  newEntriesNeeded: number,
  now: number,
  protectedKeys?: ReadonlySet<string>,
): boolean {
  if (newEntriesNeeded <= 0 || buckets.size + newEntriesNeeded <= MAX_BUCKETS) {
    return true;
  }
  if (now - lastPrunedAt >= PRUNE_INTERVAL_MS) {
    pruneExpired(now);
  }
  if (buckets.size + newEntriesNeeded <= MAX_BUCKETS) {
    return true;
  }
  return evictNonBlockedOverflow(MAX_BUCKETS - newEntriesNeeded, protectedKeys);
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
 * Either every bucket reserves a `pending` slot (protected from overflow
 * eviction), or no bucket is mutated and `{ ok: false }` is returned.
 */
export function acquireRateLimitBatch(
  specs: RateLimitSpec[],
  now: number = Date.now(),
): RateLimitReservation {
  let newEntriesNeeded = 0;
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
    if (!entry) {
      newEntriesNeeded += 1;
    } else if (entry.resetAt > now) {
      if (entry.count + entry.pending >= spec.limit) {
        return { ok: false, retryAfterMs: entry.resetAt - now };
      }
    }
  }

  if (!ensureCapacity(newEntriesNeeded, now, seenKeys)) {
    return { ok: false, retryAfterMs: maxWindowMs };
  }

  const reserved: Array<{ key: string; resetAt: number }> = [];
  for (const spec of uniqueSpecs) {
    const existing = buckets.get(spec.key);
    if (!existing || existing.resetAt <= now) {
      const resetAt = now + spec.windowMs;
      buckets.set(spec.key, {
        count: 0,
        pending: 1,
        limit: spec.limit,
        resetAt,
      });
      reserved.push({ key: spec.key, resetAt });
    } else {
      existing.limit = spec.limit;
      existing.pending += 1;
      reserved.push({ key: spec.key, resetAt: existing.resetAt });
    }
  }

  let settled = false;

  const commitFailure = (settleNow: number = Date.now()) => {
    if (settled) {
      return;
    }
    settled = true;
    for (const { key, resetAt } of reserved) {
      const entry = buckets.get(key);
      if (!entry || entry.resetAt !== resetAt || entry.resetAt <= settleNow) {
        continue;
      }
      entry.pending = Math.max(0, entry.pending - 1);
      entry.count += 1;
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
    for (const { key, resetAt } of reserved) {
      const entry = buckets.get(key);
      if (!entry || entry.resetAt !== resetAt || entry.resetAt <= settleNow) {
        continue;
      }
      entry.pending = Math.max(0, entry.pending - 1);
      if (clearSet?.has(key)) {
        entry.count = 0;
      }
      if (entry.count === 0 && entry.pending === 0) {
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
  const entry = buckets.get(key);
  if (!entry || entry.resetAt <= now) {
    if (entry) {
      buckets.delete(key);
    }
    if (!ensureCapacity(1, now)) {
      // Every slot holds an active lockout or in-flight reservation; fail
      // closed so flooding cannot evict active lockouts.
      return { ok: false, retryAfterMs: windowMs, resetAt: now + windowMs };
    }
    const resetAt = now + windowMs;
    buckets.set(key, { count: 1, pending: 0, limit, resetAt });
    return { ok: true, retryAfterMs: 0, resetAt };
  }
  entry.limit = limit;
  if (entry.count + entry.pending >= limit) {
    return {
      ok: false,
      retryAfterMs: entry.resetAt - now,
      resetAt: entry.resetAt,
    };
  }
  entry.count += 1;
  return { ok: true, retryAfterMs: 0, resetAt: entry.resetAt };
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
