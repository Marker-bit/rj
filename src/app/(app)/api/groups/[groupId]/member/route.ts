import { GroupMemberRole } from "@/generated/prisma/enums";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed, fail } from "@/lib/api-route";
import { lockGroup } from "@/lib/group-locks";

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

    const outcome = await db.$transaction(async (tx) => {
      const locked = await lockGroup(tx, params.groupId);
      if (!locked) {
        return { kind: "not-found" } as const;
      }

      const group = await tx.group.findFirst({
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
        return { kind: "not-found" } as const;
      }

      if (group.members.length > 0) {
        return { kind: "already-member" } as const;
      }

      if (group.blockedUsers.length > 0) {
        return { kind: "blocked" } as const;
      }

      const followsTarget = await tx.follow.findFirst({
        where: {
          firstId: user.id,
          secondId: targetUserId,
        },
        select: { id: true },
      });

      if (!followsTarget) {
        return { kind: "not-following" } as const;
      }

      const updatedGroup = await tx.group.update({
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

      return { kind: "added", group: updatedGroup } as const;
    });

    switch (outcome.kind) {
      case "not-found":
        return fail("Группа не найдена или недостаточно прав", 404);
      case "already-member":
        return fail("Пользователь уже состоит в группе", 400);
      case "blocked":
        return fail("Пользователь заблокирован в этой группе", 403);
      case "not-following":
        return fail(
          "Можно добавлять только пользователей из ваших подписок",
          403,
        );
      case "added":
        return NextResponse.json(outcome.group);
    }
  },
);
