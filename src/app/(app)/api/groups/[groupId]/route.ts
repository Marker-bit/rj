import { GroupMemberRole } from "@/generated/prisma/enums";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed, fail } from "@/lib/api-route";
import { lockGroup } from "@/lib/group-locks";

export const DELETE = authed<{ groupId: string }>(async ({ user, params }) => {
  const deleted = await db.$transaction(async (tx) => {
    const locked = await lockGroup(tx, params.groupId);
    if (!locked) {
      return false;
    }

    const creator = await tx.groupMember.findFirst({
      where: {
        groupId: params.groupId,
        userId: user.id,
        role: GroupMemberRole.CREATOR,
      },
      select: { id: true },
    });
    if (!creator) {
      return false;
    }

    await tx.group.delete({
      where: {
        id: params.groupId,
      },
    });
    return true;
  });

  if (!deleted) {
    return fail("Не существует группы или вы не создатель", 404);
  }

  return NextResponse.json({ message: "Группа удалена" }, { status: 200 });
});
