import { GroupMemberRole } from "@/generated/prisma/enums";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed, fail } from "@/lib/api-route";
import { lockGroup } from "@/lib/group-locks";

export const POST = authed<{ groupId: string; suggestionId: string }>(
  async ({ user, params }) => {
    const { groupId, suggestionId } = params;

    const outcome = await db.$transaction(async (tx) => {
      const locked = await lockGroup(tx, groupId);
      if (!locked) {
        return { kind: "no-access" } as const;
      }

      const member = await tx.groupMember.findFirst({
        where: {
          groupId,
          userId: user.id,
          role: {
            in: [GroupMemberRole.CREATOR, GroupMemberRole.MODERATOR],
          },
        },
        select: { id: true },
      });
      if (!member) {
        return { kind: "no-access" } as const;
      }

      const suggestion = await tx.groupBookSuggestion.findFirst({
        where: {
          id: suggestionId,
          groupId,
        },
      });
      if (!suggestion) {
        return { kind: "not-found" } as const;
      }

      await tx.groupBook.create({
        data: {
          addedById: member.id,
          title: suggestion.title,
          pages: suggestion.pages,
          author: suggestion.author,
          coverUrl: suggestion.coverUrl,
          description: suggestion.description,
          groupId,
        },
      });
      await tx.groupBookSuggestion.delete({
        where: {
          id: suggestion.id,
        },
      });
      return { kind: "approved" } as const;
    });

    if (outcome.kind === "no-access") {
      return fail(
        "Не существует группы, или вы не создатель и не модератор",
        404,
      );
    }
    if (outcome.kind === "not-found") {
      return fail("Предложение не найдено", 404);
    }

    return NextResponse.json({ message: "Книга добавлена" }, { status: 200 });
  },
);
