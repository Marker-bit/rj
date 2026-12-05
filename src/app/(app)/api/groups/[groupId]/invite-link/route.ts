import { GroupMemberRole } from "@/generated/prisma/enums";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed, fail } from "@/lib/api-route";
import { lockGroup } from "@/lib/group-locks";

async function generateInviteLinkId(
  tx: Parameters<Parameters<typeof db.$transaction>[0]>[0],
): Promise<string> {
  const id = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  const existingLink = await tx.groupInviteLink.findUnique({ where: { id } });

  return existingLink ? generateInviteLinkId(tx) : id;
}

export const POST = authed<{ groupId: string }>(async ({ user, params }) => {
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

    const id = await generateInviteLinkId(tx);
    await tx.groupInviteLink.create({
      data: {
        id,
        groupId: params.groupId,
        createdById: member.id,
      },
    });
    return { kind: "created", id } as const;
  });

  if (outcome.kind === "not-found") {
    return fail("Не существует группы", 404);
  }
  return NextResponse.json({ id: outcome.id });
});
