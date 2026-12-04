import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed, fail } from "@/lib/api-route";
import { lockGroup } from "@/lib/group-locks";

export const POST = authed<{ groupId: string; bookId: string }>(
  async ({ user, params }) => {
    const outcome = await db.$transaction(async (tx) => {
      const locked = await lockGroup(tx, params.groupId);
      if (!locked) {
        return { kind: "not-found" } as const;
      }

      const groupBook = await tx.groupBook.findFirst({
        where: {
          groupId: params.groupId,
          id: params.bookId,
          group: {
            members: {
              some: {
                userId: user.id,
              },
            },
          },
        },
        include: {
          book: {
            where: {
              userId: user.id,
            },
            select: {
              id: true,
            },
          },
        },
      });

      if (!groupBook) {
        return { kind: "not-found" } as const;
      }

      if (groupBook.book.length > 0) {
        return { kind: "duplicate" } as const;
      }

      const createdBook = await tx.book.create({
        data: {
          title: groupBook.title,
          pages: groupBook.pages,
          author: groupBook.author,
          coverUrl: groupBook.coverUrl,
          description: groupBook.description,
          groupBookId: groupBook.id,
          userId: user.id,
        },
      });

      return { kind: "created", book: createdBook } as const;
    });

    if (outcome.kind === "not-found") {
      return fail("Книга группы не найдена", 404);
    }

    if (outcome.kind === "duplicate") {
      return fail("Вы уже добавили себе эту книгу", 400);
    }

    return NextResponse.json(outcome.book);
  },
);

export const DELETE = authed<{ groupId: string; bookId: string }>(
  async ({ user, params }) => {
    const deleted = await db.$transaction(async (tx) => {
      const locked = await lockGroup(tx, params.groupId);
      if (!locked) {
        return false;
      }

      const groupBook = await tx.groupBook.findFirst({
        where: {
          groupId: params.groupId,
          id: params.bookId,
          group: {
            members: {
              some: {
                userId: user.id,
              },
            },
          },
        },
        select: {
          id: true,
        },
      });

      if (!groupBook) {
        return false;
      }

      await tx.book.deleteMany({
        where: {
          groupBookId: groupBook.id,
          userId: user.id,
        },
      });

      return true;
    });

    if (!deleted) {
      return fail("Книга группы не найдена", 404);
    }

    return NextResponse.json({ success: true }, { status: 200 });
  },
);
