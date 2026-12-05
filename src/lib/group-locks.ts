import type { Prisma } from "@/generated/prisma/client";

export async function lockGroup(
  tx: Prisma.TransactionClient,
  groupId: string,
): Promise<boolean> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM "Group" WHERE id = ${groupId} FOR UPDATE
  `;
  return rows.length > 0;
}

export type ClientGroupBookSummary = {
  id: string;
  title: string;
  readEvents: { pagesRead: number }[];
};

export type ClientGroupBook<TGroupBook extends { book: unknown[] }> = Omit<
  TGroupBook,
  "book"
> & {
  readersCount: number;
  myBook: ClientGroupBookSummary | null;
};

export function serializeGroupBookForClient<
  TBook extends {
    id: string;
    userId: string;
    title: string;
    readEvents: { pagesRead: number }[];
  },
  TGroupBook extends { book: TBook[] },
>(
  groupBook: TGroupBook,
  userId: string,
  memberUserIds?: ReadonlySet<string>,
): ClientGroupBook<TGroupBook> {
  const { book: books, ...rest } = groupBook;
  const activeReaders = new Set<string>();
  let myBook: ClientGroupBookSummary | null = null;

  for (const entry of books) {
    if (memberUserIds && !memberUserIds.has(entry.userId)) {
      continue;
    }
    activeReaders.add(entry.userId);
    if (entry.userId === userId) {
      const maxPagesRead =
        entry.readEvents.length > 0
          ? Math.max(...entry.readEvents.map((event) => event.pagesRead))
          : null;
      const candidateReadEvents =
        maxPagesRead !== null ? [{ pagesRead: maxPagesRead }] : [];
      if (
        myBook === null ||
        (myBook.readEvents.length === 0 && candidateReadEvents.length > 0) ||
        (candidateReadEvents.length > 0 &&
          myBook.readEvents.length > 0 &&
          candidateReadEvents[0].pagesRead > myBook.readEvents[0].pagesRead)
      ) {
        myBook = {
          id: entry.id,
          title: entry.title,
          readEvents: candidateReadEvents,
        };
      }
    }
  }

  return {
    ...rest,
    readersCount: activeReaders.size,
    myBook,
  };
}
