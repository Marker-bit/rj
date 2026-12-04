import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  validateRequest: vi.fn(),
  outerLinkFindUnique: vi.fn(),
  queryRaw: vi.fn(),
  txLinkFindUnique: vi.fn(),
  memberFindFirst: vi.fn(),
  groupFindFirst: vi.fn(),
  memberCreate: vi.fn(),
}));

const tx = {
  $queryRaw: mocks.queryRaw,
  groupInviteLink: { findUnique: mocks.txLinkFindUnique },
  groupMember: {
    findFirst: mocks.memberFindFirst,
    create: mocks.memberCreate,
  },
  group: { findFirst: mocks.groupFindFirst },
};

vi.mock("@/lib/server-validate-request", () => ({
  validateRequest: mocks.validateRequest,
}));
vi.mock("@/lib/db", () => ({
  db: {
    groupInviteLink: { findUnique: mocks.outerLinkFindUnique },
    $transaction: vi.fn((fn: (client: typeof tx) => unknown) => fn(tx)),
  },
}));

import { POST } from "./route";

const call = () =>
  POST({} as never, { params: Promise.resolve({ linkId: "link1" }) });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.validateRequest.mockResolvedValue({ user: { id: "u1" } });
  mocks.outerLinkFindUnique.mockResolvedValue({ id: "link1", groupId: "g1" });
  mocks.queryRaw.mockResolvedValue([{ id: "g1" }]);
  mocks.txLinkFindUnique.mockResolvedValue({ id: "link1", groupId: "g1" });
});

describe("POST /api/join-group/[linkId]", () => {
  it("acquires the group lock and returns existing groupId without creating a duplicate member", async () => {
    mocks.memberFindFirst.mockResolvedValue({ id: "m1" });

    const res = await call();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ groupId: "g1" });
    expect(mocks.queryRaw).toHaveBeenCalled();
    expect(mocks.memberCreate).not.toHaveBeenCalled();
  });

  it("rejects blocked users with 403", async () => {
    mocks.memberFindFirst.mockResolvedValue(null);
    mocks.groupFindFirst.mockResolvedValue(null);

    const res = await call();

    expect(res.status).toBe(403);
    expect(mocks.memberCreate).not.toHaveBeenCalled();
  });

  it("returns 404 if invite link was revoked before lock was acquired", async () => {
    mocks.txLinkFindUnique.mockResolvedValue(null);

    const res = await call();

    expect(res.status).toBe(404);
    expect(mocks.memberCreate).not.toHaveBeenCalled();
  });

  it("joins the group inside the locked transaction", async () => {
    mocks.memberFindFirst.mockResolvedValue(null);
    mocks.groupFindFirst.mockResolvedValue({ id: "g1" });

    const res = await call();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ groupId: "g1" });
    expect(mocks.memberCreate).toHaveBeenCalled();
  });
});
