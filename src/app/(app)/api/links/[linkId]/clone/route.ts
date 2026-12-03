import { type NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed } from "@/lib/api-route";

export const POST = authed<{ linkId: string }>(async ({ user, params }) => {
  const { linkId } = params;
  const link = await db.bookLink.findUnique({
    where: {
      id: linkId,
    },
    include: {
      book: true,
    },
  });

  if (!link) {
    return new Response("Not Found", { status: 404 });
  }

  const newBook = await db.book.create({
    data: {
      title: link.book.title,
      author: link.book.author,
      pages: link.book.pages,
      coverUrl: link.book.coverUrl,
      description: link.book.description,
      userId: user.id,
    },
  });

  return NextResponse.json({ bookId: newBook.id });
});
