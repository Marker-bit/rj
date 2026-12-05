import { GroupMemberRole } from "@/generated/prisma/enums";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  validateRequest: vi.fn(),
  queryRaw: vi.fn(),
  memberFindFirst: vi.fn(),
  groupUpdate: vi.fn(),
}));

const tx = {
  $queryRaw: mocks.queryRaw,
  groupMember: { findFirst: mocks.memberFindFirst },
  group: { update: mocks.groupUpdate },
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

const validBody = {
  title: "Dune",
  author: "Frank Herbert",
  pages: 500,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.validateRequest.mockResolvedValue({ user: { id: "u1" } });
  mocks.queryRaw.mockResolvedValue([{ id: "g1" }]);
});

describe("POST /api/groups/[groupId]/books", () => {
  it("enforces role predicate on the write and handles P2025 when demoted", async () => {
    mocks.memberFindFirst.mockResolvedValue({ id: "m1" });
    mocks.groupUpdate.mockRejectedValue({ code: "P2025" });

    const res = await POST(
      { json: vi.fn().mockResolvedValue(validBody) } as never,
      { params: Promise.resolve({ groupId: "g1" }) },
    );

    expect(res.status).toBe(404);
    expect(mocks.queryRaw).toHaveBeenCalled();
    expect(mocks.groupUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "g1",
          members: {
            some: {
              id: "m1",
              userId: "u1",
              role: {
                in: [GroupMemberRole.CREATOR, GroupMemberRole.MODERATOR],
              },
            },
          },
        }),
      }),
    );
  });

  it("rejects disallowed coverUrl with 400", async () => {
    const res = await POST(
      {
        json: vi.fn().mockResolvedValue({
          ...validBody,
          coverUrl: "http://127.0.0.1/evil.png",
        }),
      } as never,
      { params: Promise.resolve({ groupId: "g1" }) },
    );

    expect(res.status).toBe(400);
    expect(mocks.groupUpdate).not.toHaveBeenCalled();
  });
});
