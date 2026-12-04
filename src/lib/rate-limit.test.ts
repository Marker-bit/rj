import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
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

describe("getClientIp", () => {
  it("ignores proxy headers on direct connections without a trusted proxy boundary", () => {
    const headers = new Headers({
      "cf-connecting-ip": "198.51.100.7",
      "x-real-ip": "9.9.9.9",
      "x-forwarded-for": "spoofed-ip, 203.0.113.10",
    });
    expect(getClientIp(headers)).toBe("direct");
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
