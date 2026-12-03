import { type NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed, fail } from "@/lib/api-route";

export const POST = authed<{ groupId: string; bookId: string }>(
  async ({ req, user, params }) => {
    const body = await req.json();

    if (!body) {
      return new NextResponse("Bad request", {
        status: 400,
      });
    }

    if (!body.bookId) {
      return new NextResponse("Bad request", {
        status: 400,
      });
    }

    const groupBook = await db.groupBook.findFirstOrThrow({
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
      include: {
        book: true,
      },
    });

    if (groupBook.book.find((b) => b.userId === user.id)) {
      return fail("Вы уже добавили себе эту книгу", 400);
    }

    await db.groupBook.update({
      where: {
        id: groupBook.id,
      },
      data: {
        book: {
          connect: {
            id: body.bookId,
          },
        },
      },
    });

    return NextResponse.json({ success: true }, { status: 200 });
  },
);
