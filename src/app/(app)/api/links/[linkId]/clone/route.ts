import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed } from "@/lib/api-route";

export const POST = authed<{ linkId: string }>(async ({ user, params }) => {
  const { linkId } = params;
  const newBook = await db.$transaction(
    async (tx) => {
      const link = await tx.bookLink.findUnique({
        where: {
          id: linkId,
        },
        include: {
          book: {
            select: {
              title: true,
              author: true,
              pages: true,
              coverUrl: true,
              description: true,
            },
          },
        },
      });

      if (!link) {
        return null;
      }

      return tx.book.create({
        data: {
          title: link.book.title,
          author: link.book.author,
          pages: link.book.pages,
          coverUrl: link.book.coverUrl,
          description: link.book.description,
          userId: user.id,
        },
      });
    },
    { isolationLevel: "RepeatableRead" },
  );

  if (!newBook) {
    return new Response("Not Found", { status: 404 });
  }

  return NextResponse.json({ bookId: newBook.id });
});
