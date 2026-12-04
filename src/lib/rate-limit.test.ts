import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  checkClientRateLimit,
  checkRateLimit,
  clearRateLimit,
  getClientIp,
  getRateLimitBucketCountForTest,
  releaseClientRateLimit,
  releaseRateLimit,
  resetRateLimitBucketsForTest,
} from "./rate-limit";

beforeEach(() => {
  resetRateLimitBucketsForTest();
});

afterEach(() => {
  delete process.env.TRUST_CF_CONNECTING_IP;
  delete process.env.TRUST_PROXY;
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

  it("releases a reserved slot only for the matching window and deletes empty buckets", () => {
    const now = 1_000_000;
    const opts = { limit: 2, windowMs: 60_000 };

    const first = checkRateLimit("k", opts, now);
    const second = checkRateLimit("k", opts, now);
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(checkRateLimit("k", opts, now).ok).toBe(false);

    // Mismatched resetAt does not release
    releaseRateLimit("k", first.resetAt + 1, now);
    expect(checkRateLimit("k", opts, now).ok).toBe(false);

    // Matching resetAt frees one slot
    releaseRateLimit("k", second.resetAt, now);
    expect(checkRateLimit("k", opts, now).ok).toBe(true);

    // Releasing both deletes the bucket completely
    releaseRateLimit("k", first.resetAt, now);
    releaseRateLimit("k", first.resetAt, now);
    expect(getRateLimitBucketCountForTest()).toBe(0);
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

describe("getClientIp", () => {
  it("returns null on direct connections without a trusted proxy boundary", () => {
    const headers = new Headers({
      "cf-connecting-ip": "198.51.100.7",
      "x-real-ip": "9.9.9.9",
      "x-forwarded-for": "spoofed-ip, 203.0.113.10",
    });
    expect(getClientIp(headers)).toBeNull();
  });

  it("ignores cf-connecting-ip unless TRUST_CF_CONNECTING_IP=true and trusts x-real-ip when TRUST_PROXY=true", () => {
    process.env.TRUST_PROXY = "true";
    const headers = new Headers({
      "cf-connecting-ip": "198.51.100.7",
      "x-real-ip": "9.9.9.9",
    });
    expect(getClientIp(headers)).toBe("9.9.9.9");

    process.env.TRUST_CF_CONNECTING_IP = "true";
    expect(getClientIp(headers)).toBe("198.51.100.7");
  });

  it("uses the rightmost x-forwarded-for address when behind a trusted proxy", () => {
    process.env.TRUST_PROXY = "true";
    const headers = new Headers({
      "x-forwarded-for": "spoofed-ip, 203.0.113.10",
    });
    expect(getClientIp(headers)).toBe("203.0.113.10");
  });
});

describe("checkClientRateLimit / releaseClientRateLimit", () => {
  it("applies separate policies for verified IPs vs unidentified clients and supports slot release", () => {
    const now = 1_000_000;
    const policy = {
      perIp: { limit: 2, windowMs: 60_000 },
      unidentified: { limit: 5, windowMs: 60_000 },
    };

    const ip1 = checkClientRateLimit("reg", "203.0.113.10", policy, now);
    const ip2 = checkClientRateLimit("reg", "203.0.113.10", policy, now);
    expect(ip1.ok).toBe(true);
    expect(ip2.ok).toBe(true);
    expect(checkClientRateLimit("reg", "203.0.113.10", policy, now).ok).toBe(
      false,
    );
    releaseClientRateLimit("reg", "203.0.113.10", ip2.resetAt, now);
    expect(checkClientRateLimit("reg", "203.0.113.10", policy, now).ok).toBe(
      true,
    );

    // Unidentified clients use their own separate ceiling
    let lastResetAt = 0;
    for (let i = 0; i < 5; i += 1) {
      const slot = checkClientRateLimit("reg", null, policy, now);
      expect(slot.ok).toBe(true);
      lastResetAt = slot.resetAt;
    }
    expect(checkClientRateLimit("reg", null, policy, now).ok).toBe(false);
    releaseClientRateLimit("reg", null, lastResetAt, now);
    expect(checkClientRateLimit("reg", null, policy, now).ok).toBe(true);
  });
});
