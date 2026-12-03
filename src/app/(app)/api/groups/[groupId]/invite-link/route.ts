import { GroupMemberRole } from "@/generated/prisma/enums";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed, fail } from "@/lib/api-route";

async function generateInviteLinkId(): Promise<string> {
  const id = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  const existingLink = await db.groupInviteLink.findUnique({ where: { id } });

  return existingLink ? generateInviteLinkId() : id;
}

export const POST = authed<{ groupId: string }>(async ({ user, params }) => {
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
    include: {
      members: true,
    },
  });

  if (!group) return fail("Не существует группы", 404);

  const id = await generateInviteLinkId();
  const member = group.members.find((m) => m.userId === user.id);
  if (!member) return fail("Не в группе", 401);
  await db.groupInviteLink.create({
    data: {
      id,
      groupId: group.id,
      createdById: member.id,
    },
  });
  return NextResponse.json({ id });
});
