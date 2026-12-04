import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed, fail } from "@/lib/api-route";
import { groupBookSchema } from "@/lib/validation/schemas";

export const POST = authed<{ groupId: string }>(
  async ({ req, user, params }) => {
    const parsed = groupBookSchema.safeParse(
      await req.json().catch(() => null),
    );
    if (!parsed.success) {
      return fail("Некорректные данные книги", 400);
    }
    const { title, author, coverUrl, pages, description } = parsed.data;
    const member = await db.groupMember.findFirst({
      where: {
        userId: user.id,
        groupId: params.groupId,
      },
      select: { id: true },
    });
    if (!member) {
      return fail("Группа не найдена", 404);
    }
    const group = await db.group.update({
      where: {
        id: params.groupId,
      },
      data: {
        suggestions: {
          create: {
            title,
            author,
            coverUrl: coverUrl || null,
            pages,
            description: description ?? "",
            memberId: member.id,
          },
        },
      },
      select: { id: true, title: true },
    });

    return NextResponse.json(group);
  },
);
