import { GroupMemberRole } from "@/generated/prisma/enums";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { authed, fail } from "@/lib/api-route";
import { lockGroup } from "@/lib/group-locks";
import { optionalImageUrlSchema } from "@/lib/image-url";
import { groupBookSchema } from "@/lib/validation/schemas";

const groupBookPatchSchema = groupBookSchema.extend({
  coverUrl: z.union([optionalImageUrlSchema, z.null()]),
});

export const PATCH = authed<{ groupId: string; bookId: string }>(
  async ({ req, user, params }) => {
    const parsed = groupBookPatchSchema.safeParse(
      await req.json().catch(() => null),
    );
    if (!parsed.success) {
      return fail("Некорректные данные книги", 400);
    }
    const { title, author, pages, description, coverUrl } = parsed.data;

    const updated = await db.$transaction(async (tx) => {
      const locked = await lockGroup(tx, params.groupId);
      if (!locked) {
        return { count: 0 };
      }

      return tx.groupBook.updateMany({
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
          ...(description !== undefined ? { description } : {}),
          ...(coverUrl !== undefined ? { coverUrl: coverUrl || null } : {}),
        },
      });
    });

    if (updated.count === 0) {
      return fail("Книга не найдена или недостаточно прав", 404);
    }

    return NextResponse.json({ success: true }, { status: 200 });
  },
);

export const DELETE = authed<{ groupId: string; bookId: string }>(
  async ({ user, params }) => {
    const deleted = await db.$transaction(async (tx) => {
      const locked = await lockGroup(tx, params.groupId);
      if (!locked) {
        return { count: 0 };
      }

      return tx.groupBook.deleteMany({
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
    });

    if (deleted.count === 0) {
      return fail("Книга не найдена или недостаточно прав", 404);
    }

    return NextResponse.json({ success: true }, { status: 200 });
  },
);
