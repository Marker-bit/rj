import { GroupMemberRole } from "@/generated/prisma/enums";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed } from "@/lib/api-route";
import { lockGroup } from "@/lib/group-locks";

export const POST = authed<{ linkId: string }>(async ({ user, params }) => {
  const initialLink = await db.groupInviteLink.findUnique({
    where: {
      id: params.linkId,
    },
    select: {
      id: true,
      groupId: true,
    },
  });

  if (!initialLink) return new NextResponse("Not Found", { status: 404 });

  const outcome = await db.$transaction(async (tx) => {
    const locked = await lockGroup(tx, initialLink.groupId);
    if (!locked) {
      return { kind: "not-found" } as const;
    }

    const link = await tx.groupInviteLink.findUnique({
      where: {
        id: params.linkId,
      },
      select: {
        id: true,
        groupId: true,
      },
    });

    if (!link) {
      return { kind: "not-found" } as const;
    }

    const existing = await tx.groupMember.findFirst({
      where: {
        groupId: link.groupId,
        userId: user.id,
      },
      select: { id: true },
    });

    if (existing) {
      return { kind: "joined", groupId: link.groupId } as const;
    }

    const group = await tx.group.findFirst({
      where: {
        id: link.groupId,
        blockedUsers: {
          none: {
            id: user.id,
          },
        },
      },
      select: { id: true },
    });

    if (!group) {
      return { kind: "forbidden" } as const;
    }

    await tx.groupMember.create({
      data: {
        userId: user.id,
        groupId: group.id,
        role: GroupMemberRole.MEMBER,
      },
    });

    return { kind: "joined", groupId: group.id } as const;
  });

  if (outcome.kind === "not-found") {
    return new NextResponse("Not Found", { status: 404 });
  }
  if (outcome.kind === "forbidden") {
    return new NextResponse("Forbidden", { status: 403 });
  }

  return NextResponse.json({ groupId: outcome.groupId });
});
