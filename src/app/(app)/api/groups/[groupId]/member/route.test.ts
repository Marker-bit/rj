import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  validateRequest: vi.fn(),
  queryRaw: vi.fn(),
  groupFindFirst: vi.fn(),
  followFindFirst: vi.fn(),
  groupUpdate: vi.fn(),
}));

const tx = {
  $queryRaw: mocks.queryRaw,
  group: {
    findFirst: mocks.groupFindFirst,
    update: mocks.groupUpdate,
  },
  follow: {
    findFirst: mocks.followFindFirst,
  },
};

vi.mock("@/lib/server-validate-request", () => ({
  validateRequest: mocks.validateRequest,
}));
vi.mock("@/lib/db", () => ({
  db: {
    $transaction: vi.fn((fn: (client: typeof tx) => unknown) => fn(tx)),
  },
}));

import { POST } from "./route";

const call = (body: unknown) =>
  POST({ json: vi.fn().mockResolvedValue(body) } as never, {
    params: Promise.resolve({ groupId: "g1" }),
  });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.validateRequest.mockResolvedValue({ user: { id: "mod1" } });
  mocks.queryRaw.mockResolvedValue([{ id: "g1" }]);
});

describe("POST /api/groups/[groupId]/member", () => {
  it("returns 404 if caller is not a creator/moderator of the group", async () => {
    mocks.groupFindFirst.mockResolvedValue(null);
    const res = await call({ userId: "u2" });
    expect(res.status).toBe(404);
    expect(mocks.groupUpdate).not.toHaveBeenCalled();
  });

  it("returns 400 if target user is already a member", async () => {
    mocks.groupFindFirst.mockResolvedValue({
      id: "g1",
      members: [{ id: "m2" }],
      blockedUsers: [],
    });
    const res = await call({ userId: "u2" });
    expect(res.status).toBe(400);
    expect(mocks.groupUpdate).not.toHaveBeenCalled();
  });

  it("returns 403 if target user is blocked in the group", async () => {
    mocks.groupFindFirst.mockResolvedValue({
      id: "g1",
      members: [],
      blockedUsers: [{ id: "u2" }],
    });
    const res = await call({ userId: "u2" });
    expect(res.status).toBe(403);
    expect(mocks.groupUpdate).not.toHaveBeenCalled();
  });

  it("returns 403 if caller does not follow target user", async () => {
    mocks.groupFindFirst.mockResolvedValue({
      id: "g1",
      members: [],
      blockedUsers: [],
    });
    mocks.followFindFirst.mockResolvedValue(null);
    const res = await call({ userId: "u2" });
    expect(res.status).toBe(403);
    expect(mocks.groupUpdate).not.toHaveBeenCalled();
  });

  it("adds a followed user inside locked transaction", async () => {
    mocks.groupFindFirst.mockResolvedValue({
      id: "g1",
      members: [],
      blockedUsers: [],
    });
    mocks.followFindFirst.mockResolvedValue({ id: "f1" });
    mocks.groupUpdate.mockResolvedValue({ id: "g1", title: "Club" });

    const res = await call({ userId: "u2" });
    expect(res.status).toBe(200);
    expect(mocks.queryRaw).toHaveBeenCalled();
    expect(mocks.groupUpdate).toHaveBeenCalled();
  });
});
