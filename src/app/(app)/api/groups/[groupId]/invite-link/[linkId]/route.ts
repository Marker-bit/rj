import { GroupMemberRole } from "@/generated/prisma/enums";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed, fail } from "@/lib/api-route";

export const DELETE = authed<{ groupId: string; linkId: string }>(
  async ({ user, params }) => {
    const group = await db.group.findFirst({
      where: {
        id: params.groupId,
        members: {
          some: {
            userId: user.id,
            role: {
              in: [GroupMemberRole.CREATOR, GroupMemberRole.MODERATOR],
            },
          },
        },
      },
    });

    if (!group) return fail("Не существует группы", 404);

    await db.groupInviteLink.delete({
      where: {
        id: params.linkId,
        groupId: params.groupId,
      },
    });

    return NextResponse.json({ success: true }, { status: 200 });
  },
);
