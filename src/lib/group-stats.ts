import { GroupMemberRole } from "@/generated/prisma/enums";
import { isBookComplete } from "@/lib/reading-events";

const ROLE_PRIORITY: Record<GroupMemberRole, number> = {
  [GroupMemberRole.MEMBER]: 0,
  [GroupMemberRole.MODERATOR]: 1,
  [GroupMemberRole.CREATOR]: 2,
};

export function isPrivilegedGroupRole(
  role: GroupMemberRole | null | undefined,
): boolean {
  return role === GroupMemberRole.CREATOR || role === GroupMemberRole.MODERATOR;
}

/**
 * Deduplicates legacy duplicate membership rows by `userId`, keeping the row
 * with the highest effective role (`CREATOR > MODERATOR > MEMBER`).
 */
export function deduplicateGroupMembers<
  TMember extends { userId: string; role: GroupMemberRole },
>(members: TMember[]): TMember[] {
  const byUserId = new Map<string, TMember>();
  for (const member of members) {
    const existing = byUserId.get(member.userId);
    if (
      !existing ||
      ROLE_PRIORITY[member.role] > ROLE_PRIORITY[existing.role]
    ) {
      byUserId.set(member.userId, member);
    }
  }
  return [...byUserId.values()];
}

export function computeGroupBookProgress<
  TBook extends {
    userId: string;
    pages: number;
    readEvents: { pagesRead: number }[];
  },
>(memberUserIds: ReadonlySet<string>, books: TBook[]) {
  const memberBooksByUserId = new Map<string, TBook>();
  for (const book of books) {
    if (
      memberUserIds.has(book.userId) &&
      !memberBooksByUserId.has(book.userId)
    ) {
      memberBooksByUserId.set(book.userId, book);
    }
  }

  const activeMemberBooks = [...memberBooksByUserId.values()];
  const completedCount = activeMemberBooks.filter((book) =>
    isBookComplete(book),
  ).length;
  const memberCount = memberUserIds.size;
  const readingPercent =
    memberCount === 0
      ? 0
      : Math.min(100, (activeMemberBooks.length / memberCount) * 100);
  const completedPercent =
    memberCount === 0 ? 0 : Math.min(100, (completedCount / memberCount) * 100);

  return {
    memberBooksByUserId,
    activeMemberBooks,
    completedCount,
    memberCount,
    readingPercent,
    completedPercent,
  };
}

export function computeGroupOverviewCounts<
  TMember extends {
    userId: string;
    role: GroupMemberRole;
    user: { books: { id: string }[] };
  },
  TGroupBook extends {
    book: { userId: string }[];
  },
>(members: TMember[], groupBooks: TGroupBook[]) {
  const uniqueMembers = deduplicateGroupMembers(members);
  const memberUserIds = new Set(uniqueMembers.map((m) => m.userId));
  const memberCount = uniqueMembers.length;

  const groupBooksForMembers: TGroupBook[] = groupBooks.map((groupBook) => {
    const seenUsers = new Set<string>();
    return {
      ...groupBook,
      book: groupBook.book.filter((b) => {
        if (!memberUserIds.has(b.userId) || seenUsers.has(b.userId)) {
          return false;
        }
        seenUsers.add(b.userId);
        return true;
      }),
    };
  });

  const activeMembers = uniqueMembers.filter((m) => m.user.books.length > 0);
  const activeBooks = groupBooksForMembers.filter(
    (b) => memberCount > 0 && b.book.length === memberCount,
  );

  return {
    uniqueMembers,
    memberUserIds,
    memberCount,
    groupBooksForMembers,
    activeMembers,
    activeBooks,
  };
}
