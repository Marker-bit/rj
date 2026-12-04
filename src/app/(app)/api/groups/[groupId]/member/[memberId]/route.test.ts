import { GroupMemberRole } from "@/generated/prisma/enums";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  validateRequest: vi.fn(),
  groupFindFirst: vi.fn(),
  queryRaw: vi.fn(),
  memberFindFirst: vi.fn(),
  groupBookUpdateMany: vi.fn(),
  inviteLinkUpdateMany: vi.fn(),
  memberDeleteMany: vi.fn(),
  bookUpdateMany: vi.fn(),
  groupUpdate: vi.fn(),
}));

const tx = {
  $queryRaw: mocks.queryRaw,
  groupMember: {
    findFirst: mocks.memberFindFirst,
    deleteMany: mocks.memberDeleteMany,
  },
  groupBook: { updateMany: mocks.groupBookUpdateMany },
  groupInviteLink: { updateMany: mocks.inviteLinkUpdateMany },
  book: { updateMany: mocks.bookUpdateMany },
  group: { update: mocks.groupUpdate },
};

vi.mock("@/lib/server-validate-request", () => ({
  validateRequest: mocks.validateRequest,
}));
vi.mock("@/lib/db", () => ({
  db: {
    group: { findFirst: mocks.groupFindFirst },
    $transaction: vi.fn((fn: (client: typeof tx) => unknown) => fn(tx)),
  },
}));

import { DELETE } from "./route";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.validateRequest.mockResolvedValue({ user: { id: "creator-user" } });
  mocks.queryRaw.mockResolvedValue([{ id: "g1" }]);
});

describe("DELETE /api/groups/[groupId]/member/[memberId]", () => {
  it("reassigns kicked moderator's shared GroupBooks to creator before deleting membership", async () => {
    mocks.groupFindFirst.mockResolvedValue({
      id: "g1",
      members: [
        {
          id: "m-creator",
          userId: "creator-user",
          role: GroupMemberRole.CREATOR,
        },
        { id: "m-mod", userId: "mod-user", role: GroupMemberRole.MODERATOR },
      ],
    });
    mocks.memberFindFirst.mockResolvedValue({ id: "m-creator" });
    mocks.memberDeleteMany.mockResolvedValue({ count: 1 });

    const res = await DELETE({} as never, {
      params: Promise.resolve({ groupId: "g1", memberId: "m-mod" }),
    });

    expect(res.status).toBe(200);
    expect(mocks.groupBookUpdateMany).toHaveBeenCalledWith({
      where: { groupId: "g1", addedById: "m-mod" },
      data: { addedById: "m-creator" },
    });
    expect(mocks.groupBookUpdateMany.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.memberDeleteMany.mock.invocationCallOrder[0],
    );
  });
});
