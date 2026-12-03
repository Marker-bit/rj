import { GroupMemberRole } from "@/generated/prisma/enums";
import { type NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed } from "@/lib/api-route";

export const POST = authed<{ groupId: string }>(
  async ({ req, user, params }) => {
    const data = await req.json();
    const { title, author, pages, description, coverUrl } = data;
    const member = await db.groupMember.findFirstOrThrow({
      where: {
        userId: user.id,
        groupId: params.groupId,
      },
    });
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
        groupBooks: {
          create: {
            title,
            author,
            pages,
            description,
            coverUrl,
            addedById: member.id,
          },
        },
      },
    });

    return NextResponse.json(group);
  },
);
