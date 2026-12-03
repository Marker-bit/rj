import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed, fail } from "@/lib/api-route";

export const PATCH = authed<{ bookId: string }>(
  async ({ req, user, params }) => {
    const bookId = params.bookId;
    const collections: string[] = await req.json();
    const ownedCount = await db.collection.count({
      where: { id: { in: collections }, userId: user.id },
    });
    if (ownedCount !== new Set(collections).size) {
      return fail("Коллекция не найдена", 404);
    }
    const updateBook = await db.book.update({
      where: {
        id: bookId,
        userId: user.id,
      },
      data: {
        collections: {
          set: collections.map((id: string) => ({ id })),
        },
      },
    });
    // const updateBook = await db.book.update({
    //   where: {
    //     id: bookId,
    //     userId: user.id,
    //   },
    //   data: {
    //     ...data,
    //     userId: user.id,
    //   },
    // });
    return NextResponse.json(updateBook, {
      status: 200,
    });
  },
);
