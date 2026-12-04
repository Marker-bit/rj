import { GroupMemberRole } from "@/generated/prisma/enums";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed, fail } from "@/lib/api-route";
import { lockGroup } from "@/lib/group-locks";

export const PATCH = authed<{ groupId: string; memberId: string }>(
  async ({ req, user, params }) => {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return fail("Некорректный запрос", 400);
    }

    const nextRole =
      typeof body === "object" && body !== null && "role" in body
        ? body.role
        : undefined;

    if (nextRole === GroupMemberRole.CREATOR) {
      return fail("Нельзя назначить создателя", 400);
    }

    if (
      nextRole !== GroupMemberRole.MODERATOR &&
      nextRole !== GroupMemberRole.MEMBER
    ) {
      return fail("Некорректная роль участника", 400);
    }

    const outcome = await db.$transaction(async (tx) => {
      const locked = await lockGroup(tx, params.groupId);
      if (!locked) {
        return { kind: "no-group" } as const;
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
        include: {
          members: true,
        },
      });

      if (!group) {
        return { kind: "no-group" } as const;
      }

      const isActorCreator = group.members.some(
        (groupMember) =>
          groupMember.userId === user.id &&
          groupMember.role === GroupMemberRole.CREATOR,
      );
      if (!isActorCreator) {
        return { kind: "not-creator" } as const;
      }

      const member = group.members.find(
        (groupMember) => groupMember.id === params.memberId,
      );
      if (!member) {
        return { kind: "no-member" } as const;
      }

      const isTargetCreator = group.members.some(
        (groupMember) =>
          groupMember.userId === member.userId &&
          groupMember.role === GroupMemberRole.CREATOR,
      );
      if (isTargetCreator) {
        return { kind: "target-creator" } as const;
      }

      await tx.groupMember.updateMany({
        where: {
          groupId: params.groupId,
          userId: member.userId,
        },
        data: {
          role: nextRole,
        },
      });

      return { kind: "updated" } as const;
    });

    switch (outcome.kind) {
      case "no-group":
        return fail(
          "Не существует группы, вы не состоите в ней или вы не создатель и не модератор",
          404,
        );
      case "not-creator":
        return fail("Вы не создатель группы", 403);
      case "no-member":
        return fail("Не существует участника группы", 404);
      case "target-creator":
        return fail("Нельзя изменить роль создателя", 400);
      case "updated":
        return NextResponse.json({
          message: "Роль участника успешно изменена",
        });
    }
  },
);

export const DELETE = authed<{ groupId: string; memberId: string }>(
  async ({ user, params }) => {
    const outcome = await db.$transaction(async (tx) => {
      const locked = await lockGroup(tx, params.groupId);
      if (!locked) {
        return { kind: "no-group" } as const;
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
        include: {
          members: true,
        },
      });

      if (!group) {
        return { kind: "no-group" } as const;
      }

      const actorMembers = group.members.filter(
        (groupMember) => groupMember.userId === user.id,
      );
      const actorRole = actorMembers.some(
        (m) => m.role === GroupMemberRole.CREATOR,
      )
        ? GroupMemberRole.CREATOR
        : actorMembers.some((m) => m.role === GroupMemberRole.MODERATOR)
          ? GroupMemberRole.MODERATOR
          : GroupMemberRole.MEMBER;

      if (actorRole === GroupMemberRole.MEMBER) {
        return { kind: "no-group" } as const;
      }

      const member = group.members.find(
        (groupMember) => groupMember.id === params.memberId,
      );
      if (!member) {
        return { kind: "no-member" } as const;
      }

      const targetMembers = group.members.filter(
        (groupMember) => groupMember.userId === member.userId,
      );
      const targetRole = targetMembers.some(
        (m) => m.role === GroupMemberRole.CREATOR,
      )
        ? GroupMemberRole.CREATOR
        : targetMembers.some((m) => m.role === GroupMemberRole.MODERATOR)
          ? GroupMemberRole.MODERATOR
          : GroupMemberRole.MEMBER;

      if (
        actorRole === GroupMemberRole.MODERATOR &&
        targetRole === GroupMemberRole.MODERATOR
      ) {
        return {
          kind: "forbidden-target",
          message: "Модератор не может исключить модератора",
        } as const;
      }
      if (
        actorRole === GroupMemberRole.CREATOR &&
        targetRole === GroupMemberRole.CREATOR
      ) {
        return {
          kind: "forbidden-target",
          message: "Создатель не может исключить создателя",
        } as const;
      }
      if (
        actorRole === GroupMemberRole.MODERATOR &&
        targetRole === GroupMemberRole.CREATOR
      ) {
        return {
          kind: "forbidden-target",
          message: "Модератор не может исключить создателя",
        } as const;
      }

      const creator = group.members.find(
        (m) => m.role === GroupMemberRole.CREATOR,
      );
      const targetMemberIds = targetMembers.map((m) => m.id);

      if (creator && !targetMemberIds.includes(creator.id)) {
        await tx.groupBook.updateMany({
          where: {
            groupId: params.groupId,
            addedById: { in: targetMemberIds },
          },
          data: {
            addedById: creator.id,
          },
        });
        await tx.groupInviteLink.updateMany({
          where: {
            groupId: params.groupId,
            createdById: { in: targetMemberIds },
          },
          data: {
            createdById: creator.id,
          },
        });
      }

      const { count } = await tx.groupMember.deleteMany({
        where: {
          userId: member.userId,
          groupId: params.groupId,
        },
      });

      if (count === 0) {
        return { kind: "no-member" } as const;
      }

      await tx.book.updateMany({
        where: {
          userId: member.userId,
          groupBook: {
            groupId: params.groupId,
          },
        },
        data: {
          groupBookId: null,
        },
      });

      await tx.group.update({
        where: {
          id: params.groupId,
        },
        data: {
          blockedUsers: {
            connect: {
              id: member.userId,
            },
          },
        },
      });

      return { kind: "removed" } as const;
    });

    switch (outcome.kind) {
      case "no-group":
        return fail(
          "Не существует группы, вы не состоите в ней или вы не создатель и не модератор",
          404,
        );
      case "no-member":
        return fail("Не существует участника группы", 404);
      case "forbidden-target":
        return fail(outcome.message, 400);
      case "removed":
        return NextResponse.json(
          { message: "Участник исключен" },
          { status: 200 },
        );
    }
  },
);
