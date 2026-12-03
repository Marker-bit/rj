import { GroupMemberRole } from "@/generated/prisma/enums";
import { type NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed } from "@/lib/api-route";

export const POST = authed<{ groupId: string }>(
  async ({ req, user, params }) => {
    const data = await req.json();
    const group = await db.group.update({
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
      data: {
        members: {
          create: {
            userId: data.userId,
            role: GroupMemberRole.MEMBER,
          },
        },
      },
    });

    return NextResponse.json(group);
  },
);
