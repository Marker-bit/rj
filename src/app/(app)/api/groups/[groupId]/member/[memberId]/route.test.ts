import { GroupMemberRole } from "@/generated/prisma/enums";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  validateRequest: vi.fn(),
  queryRaw: vi.fn(),
  groupFindFirst: vi.fn(),
  groupBookUpdateMany: vi.fn(),
  inviteLinkUpdateMany: vi.fn(),
  memberUpdateMany: vi.fn(),
  memberDeleteMany: vi.fn(),
  bookUpdateMany: vi.fn(),
  groupUpdate: vi.fn(),
}));

const tx = {
  $queryRaw: mocks.queryRaw,
  group: {
    findFirst: mocks.groupFindFirst,
    update: mocks.groupUpdate,
  },
  groupMember: {
    updateMany: mocks.memberUpdateMany,
    deleteMany: mocks.memberDeleteMany,
  },
  groupBook: { updateMany: mocks.groupBookUpdateMany },
  groupInviteLink: { updateMany: mocks.inviteLinkUpdateMany },
  book: { updateMany: mocks.bookUpdateMany },
};

vi.mock("@/lib/server-validate-request", () => ({
  validateRequest: mocks.validateRequest,
}));
vi.mock("@/lib/db", () => ({
  db: {
    $transaction: vi.fn((fn: (client: typeof tx) => unknown) => fn(tx)),
  },
}));

import { DELETE, PATCH } from "./route";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.validateRequest.mockResolvedValue({ user: { id: "creator-user" } });
  mocks.queryRaw.mockResolvedValue([{ id: "g1" }]);
});

describe("DELETE /api/groups/[groupId]/member/[memberId]", () => {
  it("locks group before checking roles, reassigns all target rows' books to creator, and deletes all memberships for target user", async () => {
    mocks.groupFindFirst.mockResolvedValue({
      id: "g1",
      members: [
        {
          id: "m-creator",
          userId: "creator-user",
          role: GroupMemberRole.CREATOR,
        },
        { id: "m-mod", userId: "mod-user", role: GroupMemberRole.MODERATOR },
        { id: "m-dup", userId: "mod-user", role: GroupMemberRole.MEMBER },
      ],
    });
    mocks.memberDeleteMany.mockResolvedValue({ count: 2 });

    const res = await DELETE({} as never, {
      params: Promise.resolve({ groupId: "g1", memberId: "m-mod" }),
    });

    expect(res.status).toBe(200);
    expect(mocks.queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.groupFindFirst.mock.invocationCallOrder[0],
    );
    expect(mocks.groupBookUpdateMany).toHaveBeenCalledWith({
      where: { groupId: "g1", addedById: { in: ["m-mod", "m-dup"] } },
      data: { addedById: "m-creator" },
    });
    expect(mocks.inviteLinkUpdateMany).not.toHaveBeenCalled();
    expect(mocks.memberDeleteMany).toHaveBeenCalledWith({
      where: { userId: "mod-user", groupId: "g1" },
    });
    expect(mocks.groupUpdate).toHaveBeenCalledWith({
      where: { id: "g1" },
      data: { blockedUsers: { connect: { id: "mod-user" } } },
    });
    expect(mocks.groupBookUpdateMany.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.memberDeleteMany.mock.invocationCallOrder[0],
    );
  });

  it("rejects demoted actor once group lock is acquired", async () => {
    mocks.validateRequest.mockResolvedValue({ user: { id: "ex-mod" } });
    mocks.groupFindFirst.mockResolvedValue(null);

    const res = await DELETE({} as never, {
      params: Promise.resolve({ groupId: "g1", memberId: "m-target" }),
    });

    expect(res.status).toBe(404);
    expect(mocks.memberDeleteMany).not.toHaveBeenCalled();
  });
});

describe("PATCH /api/groups/[groupId]/member/[memberId]", () => {
  it("prevents creator from demoting themselves inside locked transaction", async () => {
    mocks.groupFindFirst.mockResolvedValue({
      id: "g1",
      members: [
        {
          id: "m-creator",
          userId: "creator-user",
          role: GroupMemberRole.CREATOR,
        },
      ],
    });

    const res = await PATCH(
      {
        json: vi.fn().mockResolvedValue({ role: GroupMemberRole.MODERATOR }),
      } as never,
      { params: Promise.resolve({ groupId: "g1", memberId: "m-creator" }) },
    );

    expect(res.status).toBe(400);
    expect(mocks.queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.groupFindFirst.mock.invocationCallOrder[0],
    );
    expect(mocks.memberUpdateMany).not.toHaveBeenCalled();
  });

  it("updates role inside locked transaction", async () => {
    mocks.groupFindFirst.mockResolvedValue({
      id: "g1",
      members: [
        {
          id: "m-creator",
          userId: "creator-user",
          role: GroupMemberRole.CREATOR,
        },
        { id: "m-mem", userId: "u2", role: GroupMemberRole.MEMBER },
      ],
    });

    const res = await PATCH(
      {
        json: vi.fn().mockResolvedValue({ role: GroupMemberRole.MODERATOR }),
      } as never,
      { params: Promise.resolve({ groupId: "g1", memberId: "m-mem" }) },
    );

    expect(res.status).toBe(200);
    expect(mocks.memberUpdateMany).toHaveBeenCalledWith({
      where: { groupId: "g1", userId: "u2" },
      data: { role: GroupMemberRole.MODERATOR },
    });
  });
});
