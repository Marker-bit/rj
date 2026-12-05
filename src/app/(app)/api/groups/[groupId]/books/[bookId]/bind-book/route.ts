import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed, fail } from "@/lib/api-route";
import { lockGroup } from "@/lib/group-locks";

export const POST = authed<{ groupId: string; bookId: string }>(
  async ({ req, user, params }) => {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return fail("Некорректный запрос", 400);
    }

    const targetBookId =
      typeof body === "object" &&
      body !== null &&
      "bookId" in body &&
      typeof body.bookId === "string"
        ? body.bookId.trim()
        : "";

    if (!targetBookId) {
      return fail("Не указана книга", 400);
    }

    const outcome = await db.$transaction(async (tx) => {
      const locked = await lockGroup(tx, params.groupId);
      if (!locked) {
        return { kind: "group-book-not-found" } as const;
      }

      const groupBook = await tx.groupBook.findFirst({
        where: {
          id: params.bookId,
          group: {
            id: params.groupId,
            members: {
              some: {
                userId: user.id,
              },
            },
          },
        },
        select: {
          id: true,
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
        return { kind: "group-book-not-found" } as const;
      }

      if (groupBook.book.length > 0) {
        return { kind: "already-has-copy" } as const;
      }

      const ownedBook = await tx.book.findFirst({
        where: {
          id: targetBookId,
          userId: user.id,
        },
        select: {
          id: true,
          groupBookId: true,
        },
      });

      if (!ownedBook) {
        return { kind: "book-not-found" } as const;
      }

      if (ownedBook.groupBookId) {
        return { kind: "book-already-bound" } as const;
      }

      const updated = await tx.book.updateMany({
        where: {
          id: ownedBook.id,
          userId: user.id,
          groupBookId: null,
        },
        data: {
          groupBookId: groupBook.id,
        },
      });

      if (updated.count === 0) {
        return { kind: "conflict" } as const;
      }

      return { kind: "bound" } as const;
    });

    switch (outcome.kind) {
      case "group-book-not-found":
        return fail("Книга группы не найдена", 404);
      case "already-has-copy":
        return fail("Вы уже добавили себе эту книгу", 400);
      case "book-not-found":
        return fail("Книга не найдена", 404);
      case "book-already-bound":
        return fail("Эта книга уже связана с группой", 400);
      case "conflict":
        return fail("Не удалось связать книгу", 409);
      case "bound":
        return NextResponse.json({ success: true }, { status: 200 });
    }
  },
);
