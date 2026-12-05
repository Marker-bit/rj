import { GroupMemberRole } from "@/generated/prisma/enums";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  validateRequest: vi.fn(),
  queryRaw: vi.fn(),
  groupFindUnique: vi.fn(),
  groupBookUpdateMany: vi.fn(),
  inviteLinkUpdateMany: vi.fn(),
  bookUpdateMany: vi.fn(),
  memberDeleteMany: vi.fn(),
}));

const tx = {
  $queryRaw: mocks.queryRaw,
  group: { findUnique: mocks.groupFindUnique },
  groupBook: { updateMany: mocks.groupBookUpdateMany },
  groupInviteLink: { updateMany: mocks.inviteLinkUpdateMany },
  book: { updateMany: mocks.bookUpdateMany },
  groupMember: { deleteMany: mocks.memberDeleteMany },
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

beforeEach(() => {
  vi.clearAllMocks();
  mocks.validateRequest.mockResolvedValue({ user: { id: "mod-user" } });
  mocks.queryRaw.mockResolvedValue([{ id: "g1" }]);
});

describe("POST /api/groups/[groupId]/leave", () => {
  it("reassigns moderator's shared GroupBooks to creator before deleting membership", async () => {
    mocks.groupFindUnique.mockResolvedValue({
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

    const res = await POST({} as never, {
      params: Promise.resolve({ groupId: "g1" }),
    });

    expect(res.status).toBe(200);
    expect(mocks.groupBookUpdateMany).toHaveBeenCalledWith({
      where: { groupId: "g1", addedById: { in: ["m-mod"] } },
      data: { addedById: "m-creator" },
    });
    expect(mocks.inviteLinkUpdateMany).not.toHaveBeenCalled();
    expect(mocks.bookUpdateMany).toHaveBeenCalledWith({
      where: { userId: "mod-user", groupBook: { groupId: "g1" } },
      data: { groupBookId: null },
    });
    expect(mocks.memberDeleteMany).toHaveBeenCalledWith({
      where: { userId: "mod-user", groupId: "g1" },
    });
    expect(mocks.groupBookUpdateMany.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.memberDeleteMany.mock.invocationCallOrder[0],
    );
  });
});
