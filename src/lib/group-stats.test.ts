import { describe, expect, it } from "vitest";
import { GroupMemberRole } from "@/generated/prisma/enums";
import {
  computeGroupBookProgress,
  computeGroupOverviewCounts,
  deduplicateGroupMembers,
} from "./group-stats";

describe("deduplicateGroupMembers", () => {
  it("deduplicates legacy membership rows by userId while preserving the highest role", () => {
    const unique = deduplicateGroupMembers([
      { id: "m1", userId: "u1", role: GroupMemberRole.MEMBER },
      { id: "m2", userId: "u1", role: GroupMemberRole.CREATOR },
      { id: "m3", userId: "u2", role: GroupMemberRole.MODERATOR },
      { id: "m4", userId: "u2", role: GroupMemberRole.MEMBER },
    ]);

    expect(unique).toEqual([
      { id: "m2", userId: "u1", role: GroupMemberRole.CREATOR },
      { id: "m3", userId: "u2", role: GroupMemberRole.MODERATOR },
    ]);
  });
});

describe("group stats with duplicate legacy memberships", () => {
  it("computes 100% progress and active book count for a sole member with two membership rows", () => {
    const members = [
      {
        id: "m1",
        userId: "u1",
        role: GroupMemberRole.CREATOR,
        user: { books: [{ id: "b1" }] },
      },
      {
        id: "m2",
        userId: "u1",
        role: GroupMemberRole.MEMBER,
        user: { books: [{ id: "b1" }] },
      },
    ];
    const groupBooks = [
      {
        id: "gb1",
        book: [
          {
            id: "b1",
            userId: "u1",
            pages: 200,
            readEvents: [{ pagesRead: 200 }],
          },
          {
            id: "b1-dup",
            userId: "u1",
            pages: 200,
            readEvents: [{ pagesRead: 10 }],
          },
          {
            id: "b-former",
            userId: "former-user",
            pages: 200,
            readEvents: [{ pagesRead: 200 }],
          },
        ],
      },
    ];

    const overview = computeGroupOverviewCounts(members, groupBooks);
    expect(overview.memberCount).toBe(1);
    expect(overview.activeMembers).toHaveLength(1);
    expect(overview.activeBooks).toHaveLength(1);

    const bookStats = computeGroupBookProgress(
      overview.memberUserIds,
      groupBooks[0].book,
    );
    expect(bookStats.memberCount).toBe(1);
    expect(bookStats.activeMemberBooks).toHaveLength(1);
    expect(bookStats.completedCount).toBe(1);
    expect(bookStats.readingPercent).toBe(100);
    expect(bookStats.completedPercent).toBe(100);
  });
});
