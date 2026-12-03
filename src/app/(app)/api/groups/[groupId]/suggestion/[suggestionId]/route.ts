import { GroupMemberRole } from "@/generated/prisma/enums";
import { type NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed, fail } from "@/lib/api-route";
export const POST = authed<{ groupId: string; suggestionId: string }>(
  async ({ user, params }) => {
    const { groupId, suggestionId } = params;
    const suggestion = await db.groupBookSuggestion.findFirst({
      where: {
        id: suggestionId,
        groupId,
      },
    });
    if (!suggestion) {
      return fail("Предложение не найдено", 404);
    }
    const group = await db.group.findFirst({
      where: {
        id: groupId,
        members: {
          some: {
            userId: user.id,
            role: {
              in: [GroupMemberRole.CREATOR, GroupMemberRole.MODERATOR],
            },
          },
        },
      },
      include: {
        members: true,
      },
    });
    if (!group) {
      return fail(
        "Не существует группы, или вы не создатель и не модератор",
        404,
      );
    }
    const member = group.members.find(
      (groupMember) => groupMember.userId === user.id,
    );

    if (!member) {
      return fail("Вы не состоите в этой группе", 404);
    }

    await db.groupBook.create({
      data: {
        addedById: member.id,
        title: suggestion.title,
        pages: suggestion.pages,
        author: suggestion.author,
        coverUrl: suggestion.coverUrl,
        description: suggestion.description,
        groupId: group.id,
      },
    });
    await db.groupBookSuggestion.delete({
      where: {
        id: suggestionId,
      },
    });
    return NextResponse.json({ message: "Книга добавлена" }, { status: 200 });
  },
);
