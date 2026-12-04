import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetRateLimitBucketsForTest } from "@/lib/rate-limit";

const mocks = vi.hoisted(() => ({
  verify: vi.fn(),
  userFindFirst: vi.fn(),
  createSession: vi.fn(),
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
  lucia: {
    createSession: mocks.createSession,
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

beforeEach(() => {
  vi.clearAllMocks();
  resetRateLimitBucketsForTest();
  mocks.createSession.mockResolvedValue({ id: "sess-1" });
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

    const responses = await Promise.all(
      Array.from({ length: 25 }, (_, i) =>
        POST(makeLoginRequest({ username: `user_${i}`, password: "correct" })),
      ),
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

  it("applies tight per-IP failure limits behind a trusted proxy without charging victim accounts or blocking successful logins", async () => {
    process.env.TRUST_PROXY = "true";
    mocks.userFindFirst.mockResolvedValue({
      id: "u1",
      hashedPassword: "hash",
    });

    // Successful logins behind a shared NAT IP never burn the failure quota
    mocks.verify.mockResolvedValue(true);
    const okResponses = await Promise.all(
      Array.from({ length: 25 }, (_, i) =>
        POST(
          makeLoginRequest(
            { username: `nat_user_${i}`, password: "correct" },
            { "x-real-ip": "203.0.113.50" },
          ),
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
            { "x-real-ip": "198.51.100.9" },
          ),
        ),
      ),
    );

    const blockedAttacker = await POST(
      makeLoginRequest(
        { username: "victim", password: "wrong" },
        { "x-real-ip": "198.51.100.9" },
      ),
    );
    expect(blockedAttacker.status).toBe(429);

    // Legitimate victim from another IP still logs in cleanly
    mocks.verify.mockResolvedValue(true);
    const legitVictim = await POST(
      makeLoginRequest(
        { username: "victim", password: "correct" },
        { "x-real-ip": "198.51.100.10" },
      ),
    );
    expect(legitVictim.status).toBe(200);
  });
});
