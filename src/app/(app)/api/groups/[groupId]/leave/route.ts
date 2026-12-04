import { GroupMemberRole } from "@/generated/prisma/enums";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed, fail } from "@/lib/api-route";
import { lockGroup } from "@/lib/group-locks";

export const POST = authed<{ groupId: string }>(async ({ user, params }) => {
  const outcome = await db.$transaction(async (tx) => {
    const locked = await lockGroup(tx, params.groupId);
    if (!locked) {
      return { kind: "not-found" } as const;
    }

    const group = await tx.group.findUnique({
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
      return { kind: "not-found" } as const;
    }

    const departingMembers = group.members.filter(
      (member) => member.userId === user.id,
    );
    if (
      departingMembers.some((member) => member.role === GroupMemberRole.CREATOR)
    ) {
      return { kind: "creator" } as const;
    }

    const creator = group.members.find(
      (member) => member.role === GroupMemberRole.CREATOR,
    );
    const departingIds = departingMembers.map((member) => member.id);

    if (creator && departingIds.length > 0) {
      await tx.groupBook.updateMany({
        where: {
          groupId: params.groupId,
          addedById: { in: departingIds },
        },
        data: {
          addedById: creator.id,
        },
      });
      await tx.groupInviteLink.updateMany({
        where: {
          groupId: params.groupId,
          createdById: { in: departingIds },
        },
        data: {
          createdById: creator.id,
        },
      });
    }

    await tx.book.updateMany({
      where: {
        userId: user.id,
        groupBook: {
          groupId: params.groupId,
        },
      },
      data: {
        groupBookId: null,
      },
    });

    await tx.groupMember.deleteMany({
      where: {
        userId: user.id,
        groupId: params.groupId,
      },
    });

    return { kind: "left" } as const;
  });

  if (outcome.kind === "not-found") {
    return fail("Не существует группы или вы не состоите в ней", 404);
  }
  if (outcome.kind === "creator") {
    return fail("Вы не можете покинуть группу создателем", 400);
  }

  return NextResponse.json({ message: "Вы покинули группу" });
});
