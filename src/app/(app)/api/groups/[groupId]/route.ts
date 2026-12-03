import { GroupMemberRole } from "@/generated/prisma/enums";
import { type NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed, fail } from "@/lib/api-route";

export const DELETE = authed<{ groupId: string }>(async ({ user, params }) => {
  const group = await db.group.findFirst({
    where: {
      id: params.groupId,
      members: {
        some: {
          userId: user.id,
          role: GroupMemberRole.CREATOR,
        },
      },
    },
  });

  if (!group) {
    return fail("Не существует группы или вы не создатель", 404);
  }

  await db.group.delete({
    where: {
      id: params.groupId,
    },
  });

  return NextResponse.json({ message: "Группа удалена" }, { status: 200 });
});
