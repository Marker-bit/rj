import { GroupMemberRole } from "@/generated/prisma/enums";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed, fail } from "@/lib/api-route";
import { lockGroup } from "@/lib/group-locks";
import { groupBookSchema } from "@/lib/validation/schemas";

export const POST = authed<{ groupId: string }>(
  async ({ req, user, params }) => {
    const parsed = groupBookSchema.safeParse(
      await req.json().catch(() => null),
    );
    if (!parsed.success) {
      return fail("Некорректные данные книги", 400);
    }
    const { title, author, pages, description, coverUrl } = parsed.data;
    try {
      const group = await db.$transaction(async (tx) => {
        const locked = await lockGroup(tx, params.groupId);
        if (!locked) {
          return null;
        }
        const member = await tx.groupMember.findFirst({
          where: {
            userId: user.id,
            groupId: params.groupId,
            role: {
              in: [GroupMemberRole.CREATOR, GroupMemberRole.MODERATOR],
            },
          },
          select: { id: true },
        });
        if (!member) {
          return null;
        }
        return await tx.group.update({
          where: {
            id: params.groupId,
            members: {
              some: {
                id: member.id,
                userId: user.id,
                role: {
                  in: [GroupMemberRole.CREATOR, GroupMemberRole.MODERATOR],
                },
              },
            },
          },
          data: {
            groupBooks: {
              create: {
                title,
                author,
                pages,
                description: description ?? "",
                coverUrl: coverUrl || null,
                addedById: member.id,
              },
            },
          },
          select: { id: true, title: true },
        });
      });

      if (!group) {
        return fail("Группа не найдена или недостаточно прав", 404);
      }

      return NextResponse.json(group);
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "P2025"
      ) {
        return fail("Группа не найдена или недостаточно прав", 404);
      }
      throw error;
    }
  },
);
