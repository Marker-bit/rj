import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed, fail } from "@/lib/api-route";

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

    const groupBook = await db.groupBook.findFirst({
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
      return fail("Книга группы не найдена", 404);
    }

    if (groupBook.book.length > 0) {
      return fail("Вы уже добавили себе эту книгу", 400);
    }

    const ownedBook = await db.book.findFirst({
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
      return fail("Книга не найдена", 404);
    }

    if (ownedBook.groupBookId) {
      return fail("Эта книга уже связана с группой", 400);
    }

    const updated = await db.book.updateMany({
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
      return fail("Не удалось связать книгу", 409);
    }

    return NextResponse.json({ success: true }, { status: 200 });
  },
);
