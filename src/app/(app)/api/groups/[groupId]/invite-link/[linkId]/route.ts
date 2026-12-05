import { GroupMemberRole } from "@/generated/prisma/enums";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed, fail } from "@/lib/api-route";
import { lockGroup } from "@/lib/group-locks";

export const DELETE = authed<{ groupId: string; linkId: string }>(
  async ({ user, params }) => {
    const outcome = await db.$transaction(async (tx) => {
      const locked = await lockGroup(tx, params.groupId);
      if (!locked) {
        return { kind: "not-found" } as const;
      }

      const member = await tx.groupMember.findFirst({
        where: {
          groupId: params.groupId,
          userId: user.id,
          role: {
            in: [GroupMemberRole.CREATOR, GroupMemberRole.MODERATOR],
          },
        },
        select: { id: true },
      });
      if (!member) {
        return { kind: "not-found" } as const;
      }

      const deleted = await tx.groupInviteLink.deleteMany({
        where: {
          id: params.linkId,
          groupId: params.groupId,
        },
      });
      if (deleted.count === 0) {
        return { kind: "link-not-found" } as const;
      }

      return { kind: "deleted" } as const;
    });

    if (outcome.kind === "not-found") {
      return fail("Не существует группы", 404);
    }
    if (outcome.kind === "link-not-found") {
      return fail("Ссылка не найдена", 404);
    }

    return NextResponse.json({ success: true }, { status: 200 });
  },
);
