import { GroupMemberRole } from "@/generated/prisma/enums";
import { type NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed } from "@/lib/api-route";

export const PATCH = authed<{ groupId: string; bookId: string }>(
  async ({ req, user, params }) => {
    const data = await req.json();
    const { title, author, pages, description, coverUrl } = data;

    await db.groupBook.update({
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
        description,
        coverUrl,
      },
    });

    return NextResponse.json({ success: true }, { status: 200 });
  },
);

export const DELETE = authed<{ groupId: string; bookId: string }>(
  async ({ user, params }) => {
    await db.groupBook.delete({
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

    return NextResponse.json({ success: true }, { status: 200 });
  },
);
