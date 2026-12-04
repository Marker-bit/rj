import { GroupMemberRole } from "@/generated/prisma/enums";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed, fail } from "@/lib/api-route";

export const POST = authed<{ groupId: string }>(
  async ({ req, user, params }) => {
    let data: unknown;
    try {
      data = await req.json();
    } catch {
      return fail("Некорректный запрос", 400);
    }

    const targetUserId =
      typeof data === "object" &&
      data !== null &&
      "userId" in data &&
      typeof data.userId === "string"
        ? data.userId.trim()
        : "";

    if (!targetUserId) {
      return fail("Не указан пользователь", 400);
    }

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
      select: {
        id: true,
        members: {
          where: { userId: targetUserId },
          select: { id: true },
        },
        blockedUsers: {
          where: { id: targetUserId },
          select: { id: true },
        },
      },
    });

    if (!group) {
      return fail("Группа не найдена или недостаточно прав", 404);
    }

    if (group.members.length > 0) {
      return fail("Пользователь уже состоит в группе", 400);
    }

    if (group.blockedUsers.length > 0) {
      return fail("Пользователь заблокирован в этой группе", 403);
    }

    const followsTarget = await db.follow.findFirst({
      where: {
        firstId: user.id,
        secondId: targetUserId,
      },
      select: { id: true },
    });

    if (!followsTarget) {
      return fail(
        "Можно добавлять только пользователей из ваших подписок",
        403,
      );
    }

    const updatedGroup = await db.group.update({
      where: {
        id: group.id,
      },
      data: {
        members: {
          create: {
            userId: targetUserId,
            role: GroupMemberRole.MEMBER,
          },
        },
      },
      select: {
        id: true,
        title: true,
      },
    });

    return NextResponse.json(updatedGroup);
  },
);
