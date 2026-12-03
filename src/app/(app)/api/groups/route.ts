import { GroupMemberRole } from "@/generated/prisma/enums";
import { type NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed } from "@/lib/api-route";

export const POST = authed(async ({ req, user }) => {
  const data = await req.json();
  const { title } = data;
  const group = await db.group.create({
    data: {
      title,
    },
  });
  await db.groupMember.create({
    data: {
      role: GroupMemberRole.CREATOR,
      userId: user.id,
      groupId: group.id,
    },
  });
  return NextResponse.json(group);
});
