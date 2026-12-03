import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed, fail } from "@/lib/api-route";

export const POST = authed<{ bookId: string }>(async ({ user, params }) => {
  const bookId = params.bookId;
  const book = await db.book.findFirst({
    where: { id: bookId, userId: user.id },
    select: { id: true },
  });
  if (!book) return fail("Книга не найдена", 404);
  const link = await db.bookLink.create({
    data: {
      bookId,
    },
  });
  return NextResponse.json(link);
});
