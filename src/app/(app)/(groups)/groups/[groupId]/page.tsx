import { isBookComplete } from "@/lib/reading-events";
import { GroupMemberRole } from "@/generated/prisma/enums";
import {
  BadgeCheck,
  BarChart2,
  BarChartHorizontalBig,
  Crown,
  Shield,
  User,
  Users,
} from "lucide-react";
import Link from "next/link";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { db } from "@/lib/db";
import { serializeGroupBookForClient } from "@/lib/group-locks";
import {
  computeGroupOverviewCounts,
  isPrivilegedGroupRole,
} from "@/lib/group-stats";
import { requireUser } from "@/lib/require-user";
import { publicUserSelect } from "@/lib/user-select";
import { declOfNum } from "@/lib/utils";
import { AddGroupButton } from "../add-group-button";
import { AddMemberButton } from "./add-member-button";
import Books from "./books";
import { DeleteGroupButton } from "./delete-group-button";
import { LeaveGroupButton } from "./leave-group-button";
import { LinkMemberButton } from "./link-member-button";
import { MemberActions } from "./member-actions";

export const dynamic = "force-dynamic";

export default async function Page(props: {
  params: Promise<{ groupId: string }>;
}) {
  const params = await props.params;
  const user = await requireUser();
  const snapshot = await db.$transaction(
    async (tx) => {
      const group = await tx.group.findUnique({
        where: { id: params.groupId, members: { some: { userId: user.id } } },
        include: {
          groupBooks: {
            orderBy: [{ title: "asc" }, { id: "asc" }],
            include: {
              group: true,
              book: {
                select: {
                  id: true,
                  userId: true,
                  title: true,
                  pages: true,
                  readEvents: {
                    orderBy: [{ pagesRead: "desc" }, { readAt: "desc" }],
                    select: {
                      pagesRead: true,
                    },
                  },
                },
              },
            },
          },
          members: {
            include: {
              user: {
                select: {
                  ...publicUserSelect,
                  books: {
                    where: {
                      groupBook: {
                        groupId: params.groupId,
                      },
                    },
                    select: {
                      id: true,
                    },
                  },
                },
              },
            },
          },
          suggestions: true,
          inviteLinks: true,
        },
      });
      if (!group || !group.members.some((m) => m.userId === user.id)) {
        return null;
      }

      const allGroups = await tx.group.findMany({
        where: { members: { some: { userId: user.id } } },
      });
      const myBooksFromGroup = await tx.book.findMany({
        where: {
          userId: user.id,
          groupBook: {
            groupId: group.id,
          },
        },
        include: {
          readEvents: {
            orderBy: [{ pagesRead: "desc" }, { readAt: "desc" }],
          },
        },
      });
      return { group, allGroups, myBooksFromGroup };
    },
    { isolationLevel: "RepeatableRead" },
  );
  if (!snapshot) {
    return (
      <div className="flex flex-col items-center gap-3 p-4">
        <p className="text-6xl font-black">404</p>
        <p>Группа не найдена, или вы не состоите в ней.</p>
        <Button asChild>
          <Link href="/groups">К группам</Link>
        </Button>
      </div>
    );
  }
  const { group, allGroups, myBooksFromGroup } = snapshot;

  const {
    uniqueMembers,
    memberUserIds,
    memberCount,
    groupBooksForMembers,
    activeMembers,
    activeBooks,
  } = computeGroupOverviewCounts(group.members, group.groupBooks);

  const currentMember = uniqueMembers.find((m) => m.userId === user.id);
  if (!currentMember) {
    return (
      <div className="flex flex-col items-center gap-3 p-4">
        <p className="text-6xl font-black">404</p>
        <p>Группа не найдена, или вы не состоите в ней.</p>
        <Button asChild>
          <Link href="/groups">К группам</Link>
        </Button>
      </div>
    );
  }

  const isPrivileged = isPrivilegedGroupRole(currentMember.role);
  const isMember = !isPrivileged;
  const currentUserMemberIds = new Set(
    group.members.filter((m) => m.userId === user.id).map((m) => m.id),
  );

  const stats = [
    {
      title: "Активных пользователей",
      description: "Участников, добавивших себе книги",
      value: activeMembers.length,
      max: memberCount,
    },
    {
      title: "Активных книг",
      description: "Книг, которые сохранили все участники",
      value: activeBooks.length,
      max: group.groupBooks.length,
    },
  ];

  const allBooks = groupBooksForMembers.flatMap((b) => b.book);

  const ratingDict: { [key: string]: number } = {};

  uniqueMembers.forEach((m) => {
    ratingDict[m.user.id] = allBooks
      .filter((b) => b.userId === m.user.id)
      .map((book) => book.readEvents[0]?.pagesRead || 0)
      .reduce((a, b) => a + b, 0);
  });

  const ratingKeys = Object.keys(ratingDict);

  ratingKeys.sort((a, b) => ratingDict[b] - ratingDict[a]);

  const rating = ratingKeys.map(
    (key) => uniqueMembers.find((m) => m.user.id === key)!,
  );

  const visibleSuggestions = isPrivileged
    ? group.suggestions
    : group.suggestions.filter((s) => currentUserMemberIds.has(s.memberId));

  const clientMembers = uniqueMembers.map(
    ({ user: _user, ...member }) => member,
  );
  const clientGroupBooks = group.groupBooks.map((groupBook) =>
    serializeGroupBookForClient(groupBook, user.id, memberUserIds),
  );

  const fullyReadBooks = myBooksFromGroup.filter((b) => isBookComplete(b));

  return (
    <div className="p-2 max-sm:mb-[15vh]">
      <div className="flex items-center">
        <div className="flex flex-col">
          <div className="text-3xl font-bold">
            <div>{group.title}</div>
          </div>
          <div className="flex gap-1 text-sm text-muted-foreground">
            <div>
              {group.groupBooks.length}{" "}
              {declOfNum(group.groupBooks.length, ["книга", "книги", "книг"])}
            </div>
            •
            <div>
              {memberCount}{" "}
              {declOfNum(memberCount, ["участник", "участника", "участников"])}
            </div>
            •
            <div>
              {myBooksFromGroup.length}{" "}
              {declOfNum(myBooksFromGroup.length, [
                "книга сохранена",
                "книги сохранены",
                "книг сохранено",
              ])}
            </div>
            •
            <div>
              {fullyReadBooks.length}{" "}
              {declOfNum(fullyReadBooks.length, [
                "полностью прочитана",
                "полностью прочитаны",
                "полностью прочитано",
              ])}
            </div>
          </div>
        </div>
        <div className="ml-auto flex items-center gap-2">
          {currentMember?.role === GroupMemberRole.CREATOR ? (
            <p className="max-w-48 text-xs text-muted-foreground">
              Создатель не может выйти из группы. Вы можете удалить группу.
            </p>
          ) : (
            <LeaveGroupButton groupId={group.id} />
          )}
          {currentMember?.role === GroupMemberRole.CREATOR && (
            <DeleteGroupButton groupId={group.id} />
          )}
          {allGroups.length === 1 && <AddGroupButton />}
        </div>
      </div>
      <div className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-2">
        <Books
          isMember={isMember}
          group={{
            id: group.id,
            groupBooks: clientGroupBooks,
            suggestions: visibleSuggestions,
            members: clientMembers,
          }}
          userId={user.id}
        />
        <div className="rounded-xl border p-4">
          <div className="flex items-center gap-1 text-sm text-black/70 dark:text-white/70">
            <Users className="size-4" />
            <div>Участники</div>
            <div className="ml-auto flex items-center gap-2">
              {isPrivileged && (
                <>
                  <AddMemberButton
                    group={{
                      id: group.id,
                      title: group.title,
                      members: clientMembers,
                    }}
                    isMember={isMember}
                  />
                  <LinkMemberButton
                    group={{
                      id: group.id,
                      title: group.title,
                      members: clientMembers,
                      inviteLinks: group.inviteLinks,
                    }}
                    isMember={isMember}
                  />
                </>
              )}
            </div>
          </div>
          <ScrollArea className="h-[40vh]">
            {uniqueMembers.map((member) => (
              <div
                className="mt-2 flex items-center gap-2 rounded-xl p-2 transition-all"
                key={member.id}
              >
                <Link
                  href={`/profile/${member.user.username}`}
                  key={member.id}
                  className="flex items-center gap-2 rounded-xl p-2 transition-all hover:bg-muted"
                >
                  <Avatar>
                    <AvatarImage src={member.user?.avatarUrl} />
                    <AvatarFallback>
                      {member.user?.firstName?.[0]}
                      {member.user?.lastName?.[0]}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex flex-col">
                    <div className="flex items-center gap-2 font-bold">
                      {member.user.firstName} {member.user.lastName}
                      {member.user.verified && (
                        <BadgeCheck className="size-4 text-yellow-500" />
                      )}
                    </div>
                    <div className="text-sm text-muted-foreground">
                      @{member.user.username}
                    </div>
                  </div>
                </Link>
                <div className="ml-auto flex items-center gap-1">
                  {member.userId === user?.id && <User className="size-4" />}
                  {member.role === GroupMemberRole.MODERATOR && (
                    <Shield className="size-4 text-blue-500" />
                  )}
                  {member.role === GroupMemberRole.CREATOR && (
                    <Crown className="size-4 text-yellow-500" />
                  )}
                  {member.userId !== user?.id && currentMember && (
                    <MemberActions
                      member={{
                        id: member.id,
                        role: member.role,
                        user: { username: member.user.username },
                      }}
                      groupId={group.id}
                      role={currentMember.role}
                    />
                  )}
                </div>
              </div>
            ))}
          </ScrollArea>
        </div>
        <div className="rounded-xl border p-4">
          <div className="flex items-center gap-1 text-sm text-black/70 dark:text-white/70">
            <BarChartHorizontalBig className="size-4" />
            <div>Статистика</div>
          </div>
          {stats.map((stat) => (
            <div className="mt-2 flex flex-col gap-2" key={stat.title}>
              <div className="flex justify-between">
                <div className="flex flex-col">
                  <div className="text-xl">{stat.title}</div>
                  <div className="text-sm text-muted-foreground">
                    {stat.description}
                  </div>
                </div>
                <div className="flex flex-col items-end">
                  <div className="text-xl font-bold">
                    {(stat.max === 0
                      ? 0
                      : (stat.value / stat.max) * 100
                    ).toFixed(1)}
                    %
                  </div>
                  <div className="text-sm text-muted-foreground">
                    {stat.value}/{stat.max}
                  </div>
                </div>
              </div>
              <Progress
                value={
                  stat.max === 0
                    ? 0
                    : Math.min(100, (stat.value / stat.max) * 100)
                }
              />
            </div>
          ))}
        </div>
        <div className="rounded-xl border p-4">
          <div className="flex items-center gap-1 text-sm text-black/70 dark:text-white/70">
            <BarChart2 className="size-4" />
            <div>Рейтинг</div>
          </div>
          <ScrollArea className="mt-2 flex h-[40vh] flex-col">
            {rating.map((member, i) => (
              <Link
                key={member.userId}
                href={`/groups/${group.id}/members/${member.id}`}
              >
                <div className="flex items-center gap-2 rounded-md p-2 transition-all hover:bg-black/10 dark:hover:bg-white/10">
                  <div className="relative">
                    <Avatar>
                      <AvatarImage src={member.user?.avatarUrl} />
                      <AvatarFallback>
                        {member.user?.firstName?.[0]}
                        {member.user?.lastName?.[0]}
                      </AvatarFallback>
                    </Avatar>
                    <div className="absolute bottom-0 right-0 flex size-4 translate-x-1/2 translate-y-1/2 items-center justify-center rounded-full border bg-white text-xs dark:bg-black">
                      {i + 1}
                    </div>
                  </div>
                  <div className="flex flex-col">
                    <div className="flex items-center gap-2 font-bold">
                      {member.user.firstName} {member.user.lastName}
                      {member.user.verified && (
                        <BadgeCheck className="size-4 text-yellow-500" />
                      )}
                    </div>
                    <div className="text-sm text-muted-foreground">
                      @{member.user.username}
                    </div>
                  </div>

                  <div className="ml-auto flex flex-col items-end">
                    <div className="font-bold">{ratingDict[member.userId]}</div>
                    <div className="text-sm text-muted-foreground">
                      {
                        group.groupBooks.filter((groupBook) =>
                          groupBook.book.find(
                            (book) =>
                              book.userId === member.userId &&
                              isBookComplete(book),
                          ),
                        ).length
                      }{" "}
                      / {group.groupBooks.length}
                    </div>
                  </div>
                </div>
              </Link>
            ))}
          </ScrollArea>
        </div>
      </div>
    </div>
  );
}
