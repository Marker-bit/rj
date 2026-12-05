import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  acquireRateLimitBatch,
  checkClientRateLimit,
  checkRateLimit,
  clearRateLimit,
  getClientIp,
  getRateLimitBucketCountForTest,
  resetRateLimitBucketsForTest,
} from "./rate-limit";

beforeEach(() => {
  resetRateLimitBucketsForTest();
});

afterEach(() => {
  delete process.env.TRUST_CF_CONNECTING_IP;
  delete process.env.TRUST_PROXY;
  delete process.env.TRUSTED_PROXY_HEADER;
  delete process.env.VERCEL;
  delete process.env.RAILWAY_ENVIRONMENT;
});

describe("checkRateLimit", () => {
  it("caps bucket count at MAX_BUCKETS and preserves active blocked limits under flood", () => {
    const now = 1_000_000;
    const opts = { limit: 2, windowMs: 60_000 };

    // Exhaust victim's login bucket first
    expect(checkRateLimit("login:account:victim", opts, now).ok).toBe(true);
    expect(checkRateLimit("login:account:victim", opts, now).ok).toBe(true);
    expect(checkRateLimit("login:account:victim", opts, now).ok).toBe(false);

    // Flood with >10,000 unrelated keys
    for (let i = 0; i < 10_500; i += 1) {
      checkRateLimit(`flood:${i}`, { limit: 5, windowMs: 60_000 }, now);
    }

    expect(getRateLimitBucketCountForTest()).toBeLessThanOrEqual(10_000);
    // Victim's active block must still be enforced!
    expect(checkRateLimit("login:account:victim", opts, now).ok).toBe(false);
  });

  it("blocks requests exceeding the limit within the window and supports clearing", () => {
    const now = 1_000_000;
    expect(checkRateLimit("k", { limit: 2, windowMs: 10_000 }, now).ok).toBe(
      true,
    );
    expect(checkRateLimit("k", { limit: 2, windowMs: 10_000 }, now).ok).toBe(
      true,
    );
    expect(checkRateLimit("k", { limit: 2, windowMs: 10_000 }, now).ok).toBe(
      false,
    );
    clearRateLimit("k");
    expect(checkRateLimit("k", { limit: 2, windowMs: 10_000 }, now).ok).toBe(
      true,
    );
  });
});

describe("acquireRateLimitBatch", () => {
  it("protects active pending reservations from overflow eviction and acquires batches atomically", () => {
    const now = 1_000_000;
    // Fill 9,999 of 10,000 slots with blocked buckets
    for (let i = 0; i < 9_999; i += 1) {
      checkRateLimit(`blocked:${i}`, { limit: 1, windowMs: 60_000 }, now);
    }

    // Batch requiring 3 new keys must fail atomically without inserting any partial keys
    const failedBatch = acquireRateLimitBatch(
      [
        { key: "login:ip:1.2.3.4", limit: 20, windowMs: 60_000 },
        { key: "login:ip-account:1.2.3.4:alice", limit: 5, windowMs: 60_000 },
        { key: "login:account:alice", limit: 15, windowMs: 60_000 },
      ],
      now,
    );
    expect(failedBatch.ok).toBe(false);
    expect(getRateLimitBucketCountForTest()).toBe(9_999);

    // Clear 2 slots (9,999 -> 9,997) so the 3-key batch fills the table to 10,000
    clearRateLimit("blocked:0");
    clearRateLimit("blocked:1");

    const active = acquireRateLimitBatch(
      [
        { key: "login:ip:1.2.3.4", limit: 2, windowMs: 60_000 },
        { key: "login:ip-account:1.2.3.4:alice", limit: 1, windowMs: 60_000 },
        { key: "login:account:alice", limit: 2, windowMs: 60_000 },
      ],
      now,
    );
    expect(active.ok).toBe(true);
    if (!active.ok) return;
    expect(getRateLimitBucketCountForTest()).toBe(10_000);

    // A flood cannot evict the pending reservations (even where count < limit)
    expect(
      checkRateLimit("flood:extra", { limit: 5, windowMs: 60_000 }, now).ok,
    ).toBe(false);
    // The pending ip-account slot (limit 1) still blocks concurrent attempts
    expect(
      checkRateLimit(
        "login:ip-account:1.2.3.4:alice",
        { limit: 1, windowMs: 60_000 },
        now,
      ).ok,
    ).toBe(false);

    active.release(undefined, now);
    expect(getRateLimitBucketCountForTest()).toBe(9_997);
  });

  it("does not erase unrelated live attempt counts when a batch is rejected for capacity", () => {
    const now = 1_000_000;
    // 1 unrelated live bucket with 1 of 2 attempts used + 9,999 blocked buckets = 10,000
    expect(
      checkRateLimit("unrelated:user", { limit: 2, windowMs: 60_000 }, now).ok,
    ).toBe(true);
    for (let i = 0; i < 9_999; i += 1) {
      checkRateLimit(`blocked:${i}`, { limit: 1, windowMs: 60_000 }, now);
    }

    // Batch needs 3 new slots, only 1 non-blocked bucket exists -> must fail
    // WITHOUT evicting `unrelated:user`
    const rejected = acquireRateLimitBatch(
      [
        { key: "batch:1", limit: 5, windowMs: 60_000 },
        { key: "batch:2", limit: 5, windowMs: 60_000 },
        { key: "batch:3", limit: 5, windowMs: 60_000 },
      ],
      now,
    );
    expect(rejected.ok).toBe(false);
    expect(getRateLimitBucketCountForTest()).toBe(10_000);

    // `unrelated:user` still has 1 recorded attempt, so 2nd passes and 3rd blocks
    expect(
      checkRateLimit("unrelated:user", { limit: 2, windowMs: 60_000 }, now).ok,
    ).toBe(true);
    expect(
      checkRateLimit("unrelated:user", { limit: 2, windowMs: 60_000 }, now).ok,
    ).toBe(false);
  });

  it("never exceeds MAX_BUCKETS when pruning deletes an expired requested key", () => {
    const t0 = 1_000_000;
    // 1 expired requested key + 9,999 long-lived blocked keys = 10,000
    checkRateLimit("req:expired", { limit: 5, windowMs: 1_000 }, t0);
    for (let i = 0; i < 9_999; i += 1) {
      checkRateLimit(`blocked:${i}`, { limit: 1, windowMs: 600_000 }, t0);
    }
    expect(getRateLimitBucketCountForTest()).toBe(10_000);

    // Advance past PRUNE_INTERVAL_MS so pruneExpired runs and deletes `req:expired`
    const t1 = t0 + 120_000;
    const res = acquireRateLimitBatch(
      [
        { key: "req:expired", limit: 5, windowMs: 60_000 },
        { key: "req:new", limit: 5, windowMs: 60_000 },
      ],
      t1,
    );
    // Only 1 slot freed by pruning `req:expired`, while 2 keys are needed -> must reject
    expect(res.ok).toBe(false);
    expect(getRateLimitBucketCountForTest()).toBeLessThanOrEqual(10_000);
  });

  it("preserves pending occupancy and settles failures across window rollover", () => {
    const t0 = 1_000_000;
    const specLimit1 = {
      key: "login:account:roll1",
      limit: 1,
      windowMs: 1_000,
    };
    const r0 = acquireRateLimitBatch([specLimit1], t0);
    expect(r0.ok).toBe(true);
    if (!r0.ok) return;

    // Even after the window expires, the in-flight request still occupies the only slot
    const t1 = t0 + 2_000;
    expect(acquireRateLimitBatch([specLimit1], t1).ok).toBe(false);
    expect(checkRateLimit(specLimit1.key, specLimit1, t1).ok).toBe(false);

    // With limit 2, a second request after rollover shares the bucket without dropping r1's pending slot
    const specLimit2 = {
      key: "login:account:roll2",
      limit: 2,
      windowMs: 1_000,
    };
    const req1 = acquireRateLimitBatch([specLimit2], t0);
    expect(req1.ok).toBe(true);
    if (!req1.ok) return;

    const req2 = acquireRateLimitBatch([specLimit2], t1);
    expect(req2.ok).toBe(true);
    if (!req2.ok) return;

    // Both slots are occupied by pending requests (req1 from t0 + req2 from t1)
    expect(acquireRateLimitBatch([specLimit2], t1 + 10).ok).toBe(false);

    // req1 fails after rollover -> its failure is recorded in the rolled-over window
    req1.commitFailure(t1 + 20);
    // 1 committed failure + 1 still-pending (req2) = 2 -> still blocked
    expect(acquireRateLimitBatch([specLimit2], t1 + 30).ok).toBe(false);

    // req2 succeeds without clearing -> 1 committed failure remains, so 1 slot opens
    req2.release(undefined, t1 + 40);
    expect(checkRateLimit(specLimit2.key, specLimit2, t1 + 50).ok).toBe(true);
    expect(checkRateLimit(specLimit2.key, specLimit2, t1 + 50).ok).toBe(false);

    // Clean up r0
    r0.release(undefined, t1 + 50);
  });

  it("clears completed failures on release without erasing another concurrent request's pending reservation", () => {
    const now = 1_000_000;
    const spec = { key: "login:account:alice", limit: 3, windowMs: 60_000 };

    expect(checkRateLimit(spec.key, spec, now).ok).toBe(true); // count=1

    const reqFail = acquireRateLimitBatch([spec], now); // count=1, pending=1
    const reqSuccess = acquireRateLimitBatch([spec], now); // count=1, pending=2
    expect(reqFail.ok).toBe(true);
    expect(reqSuccess.ok).toBe(true);
    if (!reqFail.ok || !reqSuccess.ok) return;

    // Succeeding request clears completed count (count=0) while keeping reqFail's pending=1
    reqSuccess.release([spec.key], now);

    // Failing request finishes and commits its failure (pending=0, count=1)
    reqFail.commitFailure(now);

    // Only 2 more failures should fit before limit 3 blocks
    expect(checkRateLimit(spec.key, spec, now).ok).toBe(true); // count=2
    expect(checkRateLimit(spec.key, spec, now).ok).toBe(true); // count=3
    expect(checkRateLimit(spec.key, spec, now).ok).toBe(false);
  });
});

describe("getClientIp", () => {
  it("returns null on direct connections without a trusted proxy boundary", () => {
    const headers = new Headers({
      "cf-connecting-ip": "198.51.100.7",
      "x-real-ip": "9.9.9.9",
      "x-forwarded-for": "spoofed-ip, 203.0.113.10",
    });
    expect(getClientIp(headers)).toBeNull();
  });

  it("ignores caller-supplied x-real-ip and cf-connecting-ip by default when TRUST_PROXY=true", () => {
    process.env.TRUST_PROXY = "true";
    const headers = new Headers({
      "cf-connecting-ip": "198.51.100.7",
      "x-real-ip": "9.9.9.9",
      "x-forwarded-for": "spoofed-ip, 203.0.113.10",
    });
    expect(getClientIp(headers)).toBe("203.0.113.10");

    process.env.TRUSTED_PROXY_HEADER = "x-real-ip";
    expect(getClientIp(headers)).toBe("9.9.9.9");

    process.env.TRUST_CF_CONNECTING_IP = "true";
    expect(getClientIp(headers)).toBe("198.51.100.7");
  });

  it("fails closed when TRUSTED_PROXY_HEADER is unrecognized or the configured header is missing", () => {
    process.env.TRUST_PROXY = "true";
    const headers = new Headers({
      "x-real-ip": "9.9.9.9",
      "x-forwarded-for": "203.0.113.10",
    });
    process.env.TRUSTED_PROXY_HEADER = "x-unknown-header";
    expect(getClientIp(headers)).toBeNull();

    process.env.TRUSTED_PROXY_HEADER = "x-real-ip";
    expect(
      getClientIp(new Headers({ "x-forwarded-for": "203.0.113.10" })),
    ).toBeNull();
  });

  it("uses the rightmost x-forwarded-for address when behind a trusted proxy", () => {
    process.env.TRUST_PROXY = "true";
    const headers = new Headers({
      "x-forwarded-for": "spoofed-ip, 203.0.113.10",
    });
    expect(getClientIp(headers)).toBe("203.0.113.10");
  });
});

describe("checkClientRateLimit", () => {
  it("applies separate policies for verified IPs vs unidentified clients", () => {
    const now = 1_000_000;
    const policy = {
      perIp: { limit: 2, windowMs: 60_000 },
      unidentified: { limit: 5, windowMs: 60_000 },
    };

    expect(checkClientRateLimit("reg", "203.0.113.10", policy, now).ok).toBe(
      true,
    );
    expect(checkClientRateLimit("reg", "203.0.113.10", policy, now).ok).toBe(
      true,
    );
    expect(checkClientRateLimit("reg", "203.0.113.10", policy, now).ok).toBe(
      false,
    );

    for (let i = 0; i < 5; i += 1) {
      expect(checkClientRateLimit("reg", null, policy, now).ok).toBe(true);
    }
    expect(checkClientRateLimit("reg", null, policy, now).ok).toBe(false);
  });
});
