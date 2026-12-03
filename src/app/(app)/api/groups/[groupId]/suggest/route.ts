import { type NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed } from "@/lib/api-route";

export const POST = authed<{ groupId: string }>(
  async ({ req, user, params }) => {
    const data = await req.json();
    const { title, author, coverUrl, pages, description } = data;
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
          },
        },
      },
      data: {
        suggestions: {
          create: {
            title,
            author,
            coverUrl,
            pages,
            description,
            memberId: member.id,
          },
        },
      },
    });

    return NextResponse.json(group);
  },
);
