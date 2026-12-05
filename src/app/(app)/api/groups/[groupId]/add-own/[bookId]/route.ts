import { GroupMemberRole } from "@/generated/prisma/enums";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed, fail } from "@/lib/api-route";
import { lockGroup } from "@/lib/group-locks";

class BookAlreadyBoundError extends Error {}

export const POST = authed<{ groupId: string; bookId: string }>(
  async ({ user, params }) => {
    try {
      const outcome = await db.$transaction(async (tx) => {
        const locked = await lockGroup(tx, params.groupId);
        if (!locked) {
          return { kind: "forbidden" } as const;
        }

        const book = await tx.book.findUnique({
          where: {
            id: params.bookId,
            userId: user.id,
          },
        });

        if (!book) {
          return { kind: "not-found" } as const;
        }

        if (book.groupBookId) {
          return { kind: "already-bound" } as const;
        }

        const groupMember = await tx.groupMember.findFirst({
          where: {
            userId: user.id,
            groupId: params.groupId,
            role: {
              in: [GroupMemberRole.CREATOR, GroupMemberRole.MODERATOR],
            },
          },
          select: { id: true },
        });

        if (!groupMember) {
          return { kind: "forbidden" } as const;
        }

        const groupBook = await tx.groupBook.create({
          data: {
            title: book.title,
            pages: book.pages,
            author: book.author,
            coverUrl: book.coverUrl,
            description: book.description,
            groupId: params.groupId,
            addedById: groupMember.id,
          },
        });

        const updated = await tx.book.updateMany({
          where: {
            id: params.bookId,
            userId: user.id,
            groupBookId: null,
          },
          data: {
            groupBookId: groupBook.id,
          },
        });

        if (updated.count === 0) {
          throw new BookAlreadyBoundError();
        }

        return { kind: "added" } as const;
      });

      switch (outcome.kind) {
        case "not-found":
          return fail("Книга не найдена", 404);
        case "already-bound":
          return fail("Эта книга уже связана с группой", 400);
        case "forbidden":
          return fail("Недостаточно прав", 403);
        case "added":
          return NextResponse.json({ success: true }, { status: 200 });
      }
    } catch (error) {
      if (error instanceof BookAlreadyBoundError) {
        return fail("Эта книга уже связана с группой", 409);
      }
      throw error;
    }
  },
);
