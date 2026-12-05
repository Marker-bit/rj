import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  validateRequest: vi.fn(),
  findFirst: vi.fn(),
  update: vi.fn(),
  cookieSet: vi.fn(),
  invalidateSession: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: vi.fn().mockResolvedValue({ set: mocks.cookieSet }),
}));
vi.mock("@/lib/auth", () => ({
  lucia: {
    invalidateSession: mocks.invalidateSession,
    createBlankSessionCookie: vi.fn(() => ({
      name: "auth_session",
      value: "",
      attributes: { httpOnly: true },
    })),
  },
}));
vi.mock("@/lib/server-validate-request", () => ({
  validateRequest: mocks.validateRequest,
}));
vi.mock("@/lib/db", () => ({
  db: {
    user: {
      findFirst: mocks.findFirst,
      update: mocks.update,
    },
  },
}));

import { DELETE, PATCH } from "./route";

const callPatch = (body: unknown) =>
  PATCH(
    {
      json: vi.fn().mockResolvedValue(body),
    } as never,
    { params: Promise.resolve({}) },
  );

beforeEach(() => {
  vi.clearAllMocks();
  mocks.validateRequest.mockResolvedValue({
    user: { id: "u1" },
    session: null,
  });
});

describe("PATCH /api/auth", () => {
  it("rejects missing username instead of coercing undefined to string", async () => {
    const res = await callPatch({
      firstName: "Иван",
      hideActivity: false,
    });
    expect(res.status).toBe(400);
    expect(mocks.findFirst).not.toHaveBeenCalled();
  });

  it("rejects empty firstName with HTTP 400", async () => {
    const res = await callPatch({
      username: "reader_1",
      firstName: "   ",
      hideActivity: false,
    });
    expect(res.status).toBe(400);
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("rejects disallowed avatarUrl with HTTP 400", async () => {
    const res = await callPatch({
      username: "reader_1",
      firstName: "Иван",
      avatarUrl: "http://169.254.169.254/latest/meta-data/",
      hideActivity: false,
    });
    expect(res.status).toBe(400);
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("preserves omitted optional fields instead of erasing them", async () => {
    mocks.findFirst.mockResolvedValue(null);
    mocks.update.mockResolvedValue({ id: "u1", username: "reader_1" });

    const res = await callPatch({
      username: "reader_1",
      firstName: "Иван",
    });

    expect(res.status).toBe(200);
    const updateArg = mocks.update.mock.calls[0]?.[0];
    expect(updateArg.data).toEqual({
      firstName: "Иван",
      username: "reader_1",
      active: true,
    });
  });

  it("clears lastName and avatarUrl when explicitly passed as empty strings", async () => {
    mocks.findFirst.mockResolvedValue(null);
    mocks.update.mockResolvedValue({ id: "u1", username: "reader_1" });

    const res = await callPatch({
      username: "reader_1",
      firstName: "Иван",
      lastName: "",
      avatarUrl: "",
      shareFollowers: "ALL",
      hideActivity: true,
    });

    expect(res.status).toBe(200);
    const updateArg = mocks.update.mock.calls[0]?.[0];
    expect(updateArg.data).toMatchObject({
      lastName: "",
      avatarUrl: "",
      shareFollowers: "ALL",
      hideActivity: true,
    });
  });

  it("returns 400 on P2002 unique username race", async () => {
    mocks.findFirst.mockResolvedValue(null);
    mocks.update.mockRejectedValue({ code: "P2002" });

    const res = await callPatch({
      username: "taken_name",
      firstName: "Иван",
    });

    expect(res.status).toBe(400);
  });
});

describe("DELETE /api/auth", () => {
  it("clears stale auth_session cookie and returns 401 when no active session exists", async () => {
    mocks.validateRequest.mockResolvedValue({ user: null, session: null });

    const res = await DELETE({} as never);

    expect(res.status).toBe(401);
    expect(mocks.cookieSet).toHaveBeenCalledWith("auth_session", "", {
      httpOnly: true,
    });
  });
});
