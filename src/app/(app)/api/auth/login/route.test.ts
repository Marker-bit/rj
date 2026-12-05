import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkRateLimit, resetRateLimitBucketsForTest } from "@/lib/rate-limit";

const mocks = vi.hoisted(() => ({
  verify: vi.fn(),
  userFindFirst: vi.fn(),
  createSessionIfPasswordCurrent: vi.fn(),
  createSessionCookie: vi.fn(),
  cookieSet: vi.fn(),
}));

vi.mock("@node-rs/argon2", () => ({
  verify: mocks.verify,
}));
vi.mock("@/lib/db", () => ({
  db: {
    user: {
      findFirst: mocks.userFindFirst,
    },
  },
}));
vi.mock("@/lib/auth", () => ({
  createSessionIfPasswordCurrent: mocks.createSessionIfPasswordCurrent,
  lucia: {
    createSessionCookie: mocks.createSessionCookie,
  },
}));
vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    set: mocks.cookieSet,
  })),
}));
vi.mock("@/lib/server-validate-request", () => ({
  validateRequest: vi.fn(),
}));

import { POST } from "./route";

function makeLoginRequest(
  body: Record<string, unknown>,
  headers: Record<string, string> = {},
) {
  return new NextRequest("http://localhost:3000/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

async function runSequential<T>(
  count: number,
  fn: (index: number) => Promise<T>,
  index = 0,
  acc: T[] = [],
): Promise<T[]> {
  if (index >= count) {
    return acc;
  }
  acc.push(await fn(index));
  return runSequential(count, fn, index + 1, acc);
}

beforeEach(() => {
  vi.clearAllMocks();
  resetRateLimitBucketsForTest();
  mocks.createSessionIfPasswordCurrent.mockResolvedValue({ id: "sess-1" });
  mocks.createSessionCookie.mockReturnValue({
    name: "auth_session",
    value: "sess-1",
    attributes: {},
  });
});

afterEach(() => {
  delete process.env.TRUST_PROXY;
  delete process.env.TRUST_CF_CONNECTING_IP;
  delete process.env.VERCEL;
  delete process.env.RAILWAY_ENVIRONMENT;
});

describe("POST /api/auth/login rate limiting", () => {
  it("does not consume shared login quota on successful logins in default direct deployments", async () => {
    mocks.userFindFirst.mockResolvedValue({
      id: "u1",
      hashedPassword: "hash",
    });
    mocks.verify.mockResolvedValue(true);

    const responses = await runSequential(25, (i) =>
      POST(makeLoginRequest({ username: `user_${i}`, password: "correct" })),
    );
    expect(responses.every((res) => res.status === 200)).toBe(true);
  });

  it("enforces per-account lockouts on direct deployments without sharing a 20-attempt global wall", async () => {
    mocks.userFindFirst.mockResolvedValue({
      id: "u1",
      hashedPassword: "hash",
    });
    mocks.verify.mockResolvedValue(false);

    // 25 failed attempts across different accounts do not trip the unidentified ceiling (200)
    const spreadResponses = await Promise.all(
      Array.from({ length: 25 }, (_, i) =>
        POST(makeLoginRequest({ username: `other_${i}`, password: "wrong" })),
      ),
    );
    expect(spreadResponses.every((res) => res.status === 400)).toBe(true);

    // 15 failed attempts against one account lock out that account on attempt 16
    const targetResponses = await Promise.all(
      Array.from({ length: 15 }, () =>
        POST(makeLoginRequest({ username: "victim", password: "wrong" })),
      ),
    );
    expect(targetResponses.every((res) => res.status === 400)).toBe(true);

    const lockedRes = await POST(
      makeLoginRequest({ username: "victim", password: "wrong" }),
    );
    expect(lockedRes.status).toBe(429);
  });

  it("blocks concurrent bursts while password verification is pending", async () => {
    process.env.TRUST_PROXY = "true";
    mocks.userFindFirst.mockResolvedValue({
      id: "u1",
      hashedPassword: "hash",
    });

    let resolveVerify!: (valid: boolean) => void;
    const pendingVerify = new Promise<boolean>((resolve) => {
      resolveVerify = resolve;
    });
    mocks.verify.mockReturnValue(pendingVerify);

    // Launch 10 concurrent wrong-password requests for the same IP + account (limit 5)
    const inFlight = Array.from({ length: 10 }, () =>
      POST(
        makeLoginRequest(
          { username: "alice", password: "wrong" },
          { "x-forwarded-for": "198.51.100.42" },
        ),
      ),
    );

    // Release pending verifications after all requests have entered the handler
    await Promise.resolve();
    await Promise.resolve();
    resolveVerify(false);

    const responses = await Promise.all(inFlight);
    const statuses = responses.map((res) => res.status);
    expect(statuses.filter((s) => s === 400)).toHaveLength(5);
    expect(statuses.filter((s) => s === 429)).toHaveLength(5);
    expect(mocks.verify).toHaveBeenCalledTimes(5);
  });

  it("preserves concurrent failing login reservations when another login for the same account succeeds", async () => {
    process.env.TRUST_PROXY = "true";
    mocks.userFindFirst.mockResolvedValue({
      id: "u1",
      hashedPassword: "hash",
    });

    let resolveFailingVerify!: (valid: boolean) => void;
    const failingPending = new Promise<boolean>((resolve) => {
      resolveFailingVerify = resolve;
    });

    mocks.verify
      .mockReturnValueOnce(failingPending)
      .mockResolvedValueOnce(true);

    // Start failing attempt (stays pending), then complete a valid login concurrently
    const failingPromise = POST(
      makeLoginRequest(
        { username: "alice", password: "wrong" },
        { "x-forwarded-for": "198.51.100.77" },
      ),
    );
    const successRes = await POST(
      makeLoginRequest(
        { username: "alice", password: "correct" },
        { "x-forwarded-for": "198.51.100.77" },
      ),
    );
    expect(successRes.status).toBe(200);

    // Now the earlier concurrent attempt fails; its failure must still be counted
    resolveFailingVerify(false);
    const failedRes = await failingPromise;
    expect(failedRes.status).toBe(400);

    // 4 more failures reach the per-IP+account limit (5), so the 5th additional attempt gets 429
    mocks.verify.mockResolvedValue(false);
    const fourMore = await runSequential(4, () =>
      POST(
        makeLoginRequest(
          { username: "alice", password: "wrong" },
          { "x-forwarded-for": "198.51.100.77" },
        ),
      ),
    );
    expect(fourMore.every((res) => res.status === 400)).toBe(true);

    const sixthTotal = await POST(
      makeLoginRequest(
        { username: "alice", password: "wrong" },
        { "x-forwarded-for": "198.51.100.77" },
      ),
    );
    expect(sixthTotal.status).toBe(429);
  });

  it("fails closed atomically without hitting the database or Argon2 when the rate-limit table cannot fit all login buckets", async () => {
    process.env.TRUST_PROXY = "true";
    const now = Date.now();
    // Leave only 1 free slot while login needs 3 new buckets (client, ip-account, account)
    for (let i = 0; i < 9_999; i += 1) {
      checkRateLimit(`saturated:${i}`, { limit: 1, windowMs: 60_000 }, now);
    }

    const res = await POST(
      makeLoginRequest(
        { username: "fresh_user", password: "password123" },
        { "x-forwarded-for": "198.51.100.88" },
      ),
    );
    expect(res.status).toBe(429);
    expect(mocks.userFindFirst).not.toHaveBeenCalled();
    expect(mocks.verify).not.toHaveBeenCalled();
  });

  it("allows existing users with passwords longer than 256 characters to log in", async () => {
    mocks.userFindFirst.mockResolvedValue({
      id: "u-legacy",
      hashedPassword: "hash",
    });
    mocks.verify.mockResolvedValue(true);

    const longPassword = "p".repeat(300);
    const res = await POST(
      makeLoginRequest({ username: "legacy_user", password: longPassword }),
    );
    expect(res.status).toBe(200);
    expect(mocks.verify).toHaveBeenCalledWith("hash", longPassword);
  });

  it("rejects login without issuing a cookie if the password changed during verification", async () => {
    mocks.userFindFirst.mockResolvedValue({
      id: "u1",
      hashedPassword: "old-hash",
    });
    mocks.verify.mockResolvedValue(true);
    mocks.createSessionIfPasswordCurrent.mockResolvedValueOnce(null);

    const res = await POST(
      makeLoginRequest({ username: "alice", password: "old-password" }),
    );
    expect(res.status).toBe(400);
    expect(mocks.createSessionIfPasswordCurrent).toHaveBeenCalledWith(
      "u1",
      "old-hash",
    );
    expect(mocks.cookieSet).not.toHaveBeenCalled();
  });

  it("applies tight per-IP failure limits behind a trusted proxy without charging victim accounts or blocking successful logins", async () => {
    process.env.TRUST_PROXY = "true";
    mocks.userFindFirst.mockResolvedValue({
      id: "u1",
      hashedPassword: "hash",
    });

    // Sequential successful logins behind a shared NAT IP never burn the failure quota
    mocks.verify.mockResolvedValue(true);
    const okResponses = await runSequential(25, (i) =>
      POST(
        makeLoginRequest(
          { username: `nat_user_${i}`, password: "correct" },
          { "x-forwarded-for": "203.0.113.50" },
        ),
      ),
    );
    expect(okResponses.every((res) => res.status === 200)).toBe(true);

    // 20 failed attempts from attacker IP lock out that IP on attempt 21
    mocks.verify.mockResolvedValue(false);
    await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        POST(
          makeLoginRequest(
            { username: `probe_${i}`, password: "wrong" },
            { "x-forwarded-for": "198.51.100.9" },
          ),
        ),
      ),
    );

    const blockedAttacker = await POST(
      makeLoginRequest(
        { username: "victim", password: "wrong" },
        { "x-forwarded-for": "198.51.100.9" },
      ),
    );
    expect(blockedAttacker.status).toBe(429);

    // Legitimate victim from another IP still logs in cleanly
    mocks.verify.mockResolvedValue(true);
    const legitVictim = await POST(
      makeLoginRequest(
        { username: "victim", password: "correct" },
        { "x-forwarded-for": "198.51.100.10" },
      ),
    );
    expect(legitVictim.status).toBe(200);
  });
});
