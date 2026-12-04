import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  validateRequest: vi.fn(),
  findFirst: vi.fn(),
  update: vi.fn(),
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

import { PATCH } from "./route";

const callPatch = (body: unknown) =>
  PATCH(
    {
      json: vi.fn().mockResolvedValue(body),
    } as never,
    { params: Promise.resolve({}) },
  );

beforeEach(() => {
  vi.clearAllMocks();
  mocks.validateRequest.mockResolvedValue({ user: { id: "u1" } });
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
});
