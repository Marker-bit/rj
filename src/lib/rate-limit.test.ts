import { beforeEach, describe, expect, it } from "vitest";
import {
  checkRateLimit,
  getClientIp,
  getRateLimitBucketCountForTest,
  resetRateLimitBucketsForTest,
} from "./rate-limit";

beforeEach(() => {
  resetRateLimitBucketsForTest();
});

describe("checkRateLimit", () => {
  it("caps bucket count at MAX_BUCKETS under key flooding", () => {
    const now = 1_000_000;
    for (let i = 0; i < 10_500; i += 1) {
      checkRateLimit(`flood:${i}`, { limit: 5, windowMs: 60_000 }, now);
    }
    expect(getRateLimitBucketCountForTest()).toBeLessThanOrEqual(10_000);
  });

  it("blocks requests exceeding the limit within the window", () => {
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
    expect(
      checkRateLimit("k", { limit: 2, windowMs: 10_000 }, now + 10_001).ok,
    ).toBe(true);
  });
});

describe("getClientIp", () => {
  it("prefers x-real-ip / cf-connecting-ip over x-forwarded-for", () => {
    const headers = new Headers({
      "x-forwarded-for": "1.1.1.1, 2.2.2.2",
      "x-real-ip": "9.9.9.9",
    });
    expect(getClientIp(headers)).toBe("9.9.9.9");
  });

  it("uses the rightmost x-forwarded-for address instead of the spoofable leftmost", () => {
    const headers = new Headers({
      "x-forwarded-for": "spoofed-ip, 203.0.113.10",
    });
    expect(getClientIp(headers)).toBe("203.0.113.10");
  });
});
