import { GroupMemberRole } from "@/generated/prisma/enums";
import { type NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed } from "@/lib/api-route";

export const POST = authed<{ linkId: string }>(async ({ user, params }) => {
  const link = await db.groupInviteLink.findUnique({
    where: {
      id: params.linkId,
    },
  });

  if (!link) return new NextResponse("Not Found", { status: 404 });

  const existing = await db.groupMember.findFirst({
    where: {
      groupId: link.groupId,
      userId: user.id,
    },
  });

  if (existing) return NextResponse.json({ groupId: link.groupId });

  const group = await db.group.findFirst({
    where: {
      id: link.groupId,
      blockedUsers: {
        none: {
          id: user.id,
        },
      },
    },
  });

  if (!group) return new NextResponse("Forbidden", { status: 403 });

  await db.groupMember.create({
    data: {
      userId: user.id,
      groupId: group.id,
      role: GroupMemberRole.MEMBER,
    },
  });

  return NextResponse.json({ groupId: group.id });
});
