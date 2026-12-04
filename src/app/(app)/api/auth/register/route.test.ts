import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetRateLimitBucketsForTest } from "@/lib/rate-limit";

const mocks = vi.hoisted(() => ({
  validateRequest: vi.fn(),
  hash: vi.fn(),
  userFindFirst: vi.fn(),
  userCreate: vi.fn(),
  createSessionPayload: vi.fn(),
  createSessionCookie: vi.fn(),
  cookieSet: vi.fn(),
}));

vi.mock("@/lib/server-validate-request", () => ({
  validateRequest: mocks.validateRequest,
}));
vi.mock("@node-rs/argon2", () => ({
  hash: mocks.hash,
}));
vi.mock("@/lib/db", () => ({
  db: {
    user: {
      findFirst: mocks.userFindFirst,
      create: mocks.userCreate,
    },
  },
}));
vi.mock("@/lib/auth", () => ({
  createSessionPayload: mocks.createSessionPayload,
  lucia: {
    createSessionCookie: mocks.createSessionCookie,
  },
}));
vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    set: mocks.cookieSet,
  })),
}));

import { POST } from "./route";

function makeRegisterRequest(body: Record<string, unknown>) {
  return new NextRequest("http://localhost:3000/api/auth/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  resetRateLimitBucketsForTest();
  mocks.validateRequest.mockResolvedValue({ user: null });
  mocks.hash.mockResolvedValue("hashed-pw");
  mocks.userFindFirst.mockResolvedValue(null);
  mocks.createSessionPayload.mockReturnValue({
    id: "init-session-id",
    expiresAt: new Date("2026-01-01T00:00:00Z"),
  });
  mocks.createSessionCookie.mockReturnValue({
    name: "auth_session",
    value: "init-session-id",
    attributes: {},
  });
});

describe("POST /api/auth/register", () => {
  it("creates the user and initial session atomically in a single nested write", async () => {
    mocks.userCreate.mockResolvedValue({ id: "u-new" });

    const res = await POST(
      makeRegisterRequest({
        username: "new_reader",
        password: "password123",
        firstName: "Иван",
        lastName: "Петров",
      }),
    );

    expect(res.status).toBe(200);
    expect(mocks.userCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          username: "new_reader",
          hashedPassword: "hashed-pw",
          sessions: {
            create: {
              id: "init-session-id",
              expiresAt: new Date("2026-01-01T00:00:00Z"),
            },
          },
        }),
      }),
    );
    expect(mocks.createSessionCookie).toHaveBeenCalledWith("init-session-id");
    expect(mocks.cookieSet).toHaveBeenCalledTimes(1);
  });

  it("returns 400 without setting a session cookie on duplicate username race (P2002)", async () => {
    mocks.userCreate.mockRejectedValue({ code: "P2002" });

    const res = await POST(
      makeRegisterRequest({
        username: "taken_user",
        password: "password123",
        firstName: "Иван",
        lastName: "Петров",
      }),
    );

    expect(res.status).toBe(400);
    expect(mocks.cookieSet).not.toHaveBeenCalled();
  });
});
