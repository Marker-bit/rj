import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed, fail } from "@/lib/api-route";

export const POST = authed<{ groupId: string; bookId: string }>(
  async ({ user, params }) => {
    const groupBook = await db.groupBook.findFirst({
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
      return fail("Книга группы не найдена", 404);
    }

    if (groupBook.book.length > 0) {
      return fail("Вы уже добавили себе эту книгу", 400);
    }

    const createdBook = await db.book.create({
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

    return NextResponse.json(createdBook);
  },
);

export const DELETE = authed<{ groupId: string; bookId: string }>(
  async ({ user, params }) => {
    const groupBook = await db.groupBook.findFirst({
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
      return fail("Книга группы не найдена", 404);
    }

    await db.book.deleteMany({
      where: {
        groupBookId: groupBook.id,
        userId: user.id,
      },
    });

    return NextResponse.json({ success: true }, { status: 200 });
  },
);
