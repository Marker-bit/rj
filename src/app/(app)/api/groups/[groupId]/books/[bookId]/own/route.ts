import { type NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed } from "@/lib/api-route";

export const POST = authed<{ groupId: string; bookId: string }>(
  async ({ user, params }) => {
    const groupBook = await db.groupBook.findFirstOrThrow({
      where: {
        groupId: params.groupId,
        id: params.bookId,
      },
    });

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
    const groupBook = await db.groupBook.findFirstOrThrow({
      where: {
        groupId: params.groupId,
        id: params.bookId,
      },
    });

    await db.book.deleteMany({
      where: {
        groupBookId: groupBook.id,
        userId: user.id,
      },
    });

    return NextResponse.json({ success: true }, { status: 200 });
  },
);
