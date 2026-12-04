import { GroupMemberRole } from "@/generated/prisma/enums";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed, fail } from "@/lib/api-route";
import { groupBookSchema } from "@/lib/validation/schemas";

export const PATCH = authed<{ groupId: string; bookId: string }>(
  async ({ req, user, params }) => {
    const parsed = groupBookSchema.safeParse(
      await req.json().catch(() => null),
    );
    if (!parsed.success) {
      return fail("Некорректные данные книги", 400);
    }
    const { title, author, pages, description, coverUrl } = parsed.data;

    const updated = await db.groupBook.updateMany({
      where: {
        groupId: params.groupId,
        id: params.bookId,
        group: {
          members: {
            some: {
              userId: user.id,
              role: {
                in: [GroupMemberRole.CREATOR, GroupMemberRole.MODERATOR],
              },
            },
          },
        },
      },
      data: {
        title,
        author,
        pages,
        description: description ?? "",
        coverUrl: coverUrl || null,
      },
    });

    if (updated.count === 0) {
      return fail("Книга не найдена или недостаточно прав", 404);
    }

    return NextResponse.json({ success: true }, { status: 200 });
  },
);

export const DELETE = authed<{ groupId: string; bookId: string }>(
  async ({ user, params }) => {
    const deleted = await db.groupBook.deleteMany({
      where: {
        groupId: params.groupId,
        id: params.bookId,
        group: {
          members: {
            some: {
              userId: user.id,
              role: {
                in: [GroupMemberRole.CREATOR, GroupMemberRole.MODERATOR],
              },
            },
          },
        },
      },
    });

    if (deleted.count === 0) {
      return fail("Книга не найдена или недостаточно прав", 404);
    }

    return NextResponse.json({ success: true }, { status: 200 });
  },
);
