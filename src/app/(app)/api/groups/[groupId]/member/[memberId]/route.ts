import { GroupMemberRole } from "@/generated/prisma/enums";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed, fail } from "@/lib/api-route";
import { lockGroup } from "@/lib/group-locks";

export const PATCH = authed<{ groupId: string; memberId: string }>(
  async ({ req, user, params }) => {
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

    if (!group) {
      return fail(
        "Не существует группы, вы не состоите в ней или вы не создатель и не модератор",
        404,
      );
    }

    const userMember = group.members.find(
      (groupMember) => groupMember.userId === user.id,
    );
    const member = group.members.find(
      (groupMember) => groupMember.id === params.memberId,
    );
    const body = (await req.json()) as { role: GroupMemberRole };

    if (userMember?.role !== GroupMemberRole.CREATOR) {
      return fail("Вы не создатель группы", 403);
    }

    if (body.role === GroupMemberRole.CREATOR) {
      return fail("Нельзя назначить создателя", 400);
    }

    if (!member) {
      return fail("Не существует участника группы", 404);
    }

    await db.groupMember.update({
      where: {
        id: params.memberId,
      },
      data: {
        role: body.role,
      },
    });

    return NextResponse.json({
      message: "Роль участника успешно изменена",
    });
  },
);

export const DELETE = authed<{ groupId: string; memberId: string }>(
  async ({ user, params }) => {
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

    if (!group) {
      return fail(
        "Не существует группы, вы не состоите в ней или вы не создатель и не модератор",
        404,
      );
    }

    const userMember = group.members.find(
      (groupMember) => groupMember.userId === user.id,
    );
    const member = group.members.find(
      (groupMember) => groupMember.id === params.memberId,
    );

    if (!member) {
      return fail("Не существует участника группы", 404);
    }

    if (
      userMember?.role === GroupMemberRole.MODERATOR &&
      member?.role === GroupMemberRole.MODERATOR
    ) {
      return fail("Модератор не может исключить модератора", 400);
    } else if (
      userMember?.role === GroupMemberRole.CREATOR &&
      member?.role === GroupMemberRole.CREATOR
    ) {
      return fail("Создатель не может исключить создателя", 400);
    } else if (
      userMember?.role === GroupMemberRole.MODERATOR &&
      member?.role === GroupMemberRole.CREATOR
    ) {
      return fail("Модератор не может исключить создателя", 400);
    }

    const memberRemoved = await db.$transaction(async (tx) => {
      const locked = await lockGroup(tx, params.groupId);
      if (!locked) {
        return false;
      }

      const creator = await tx.groupMember.findFirst({
        where: {
          groupId: params.groupId,
          role: GroupMemberRole.CREATOR,
        },
        select: { id: true },
      });

      if (creator && creator.id !== params.memberId) {
        await tx.groupBook.updateMany({
          where: {
            groupId: params.groupId,
            addedById: params.memberId,
          },
          data: {
            addedById: creator.id,
          },
        });
        await tx.groupInviteLink.updateMany({
          where: {
            groupId: params.groupId,
            createdById: params.memberId,
          },
          data: {
            createdById: creator.id,
          },
        });
      }

      const { count } = await tx.groupMember.deleteMany({
        where: {
          id: params.memberId,
          groupId: params.groupId,
        },
      });

      if (count === 0) {
        return false;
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

      return true;
    });

    if (!memberRemoved) {
      return fail("Не существует участника группы", 404);
    }

    return NextResponse.json({ message: "Участник исключен" }, { status: 200 });
  },
);
