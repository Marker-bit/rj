import { GroupMemberRole } from "@/generated/prisma/enums";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed, fail } from "@/lib/api-route";

export const POST = authed<{ groupId: string }>(async ({ user, params }) => {
  const group = await db.group.findUnique({
    where: {
      id: params.groupId,
      members: {
        some: {
          userId: user.id,
        },
      },
    },
    include: {
      members: true,
    },
  });

  if (!group) {
    return fail("Не существует группы или вы не состоите в ней", 404);
  }

  if (
    group.members.find((member) => member.userId === user.id)?.role ===
    GroupMemberRole.CREATOR
  ) {
    return fail("Вы не можете покинуть группу создателем", 400);
  }

  await db.$transaction([
    db.book.updateMany({
      where: {
        userId: user.id,
        groupBook: {
          groupId: params.groupId,
        },
      },
      data: {
        groupBookId: null,
      },
    }),
    db.groupMember.deleteMany({
      where: {
        userId: user.id,
        groupId: params.groupId,
      },
    }),
  ]);

  return NextResponse.json({ message: "Вы покинули группу" });
});
