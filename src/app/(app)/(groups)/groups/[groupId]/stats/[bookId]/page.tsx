import { GroupMemberRole } from "@/generated/prisma/enums";
import { isBookComplete } from "@/lib/reading-events";
import { BarChartHorizontalBig, ChevronLeft } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { db } from "@/lib/db";
import { isRenderableImageSrc } from "@/lib/image-url";
import { requireUser } from "@/lib/require-user";
import { publicUserSelect } from "@/lib/user-select";
import { MemberInfo } from "./member";

export const dynamic = "force-dynamic";

export default async function Page(props: {
  params: Promise<{ groupId: string; bookId: string }>;
}) {
  const params = await props.params;
  const user = await requireUser();

  const group = await db.group.findUnique({
    where: { id: params.groupId, members: { some: { userId: user.id } } },
    select: {
      id: true,
      members: {
        include: {
          user: { select: publicUserSelect },
        },
      },
    },
  });
  if (!group) {
    notFound();
  }

  const groupBook = await db.groupBook.findUnique({
    where: { id: params.bookId, groupId: params.groupId },
    include: {
      group: true,
      book: {
        include: {
          user: { select: publicUserSelect },
          readEvents: {
            orderBy: [{ pagesRead: "desc" }, { readAt: "desc" }],
          },
        },
      },
    },
  });
  if (!groupBook) {
    notFound();
  }

  const memberUserIds = new Set(group.members.map((m) => m.userId));
  const memberBooksByUserId = new Map<
    string,
    (typeof groupBook.book)[number]
  >();
  for (const book of groupBook.book) {
    if (
      memberUserIds.has(book.userId) &&
      !memberBooksByUserId.has(book.userId)
    ) {
      memberBooksByUserId.set(book.userId, book);
    }
  }
  const activeMemberBooks = [...memberBooksByUserId.values()];
  const completedCount = activeMemberBooks.filter((book) =>
    isBookComplete(book),
  ).length;
  const readingPercent =
    group.members.length === 0
      ? 0
      : Math.min(100, (activeMemberBooks.length / group.members.length) * 100);
  const completedPercent =
    group.members.length === 0
      ? 0
      : Math.min(100, (completedCount / group.members.length) * 100);

  const ratingDict: Record<string, number | null> = {};

  group.members.forEach((m) => {
    const book = memberBooksByUserId.get(m.userId);

    ratingDict[m.userId] =
      book === undefined
        ? null
        : book.readEvents.length === 0
          ? 0
          : book.readEvents[0].pagesRead;
  });

  const ratingKeys = [...Object.keys(ratingDict)];

  ratingKeys.sort((a, b) => (ratingDict[b] || 0) - (ratingDict[a] || 0));

  const rating = ratingKeys.map(
    (key) => group.members.find((m) => m.userId === key)!,
  );

  const currentMember = group.members.find((m) => m.userId === user.id);

  return (
    <div className="flex flex-col p-8 max-sm:mb-24">
      <Link href={`/groups/${groupBook.groupId}`} className="mb-2">
        <Button className="w-fit items-center gap-2">
          <ChevronLeft className="size-4" />
          Назад
        </Button>
      </Link>
      <div className="flex gap-2">
        {groupBook.coverUrl && isRenderableImageSrc(groupBook.coverUrl) && (
          <Image
            src={groupBook.coverUrl}
            alt={`Обложка книги «${groupBook.title}»`}
            width={500}
            height={500}
            className="h-40 w-auto rounded-md"
          />
        )}
        <div className="flex flex-col">
          <div className="text-xl font-bold">{groupBook.title}</div>
          <div className="text-sm text-muted-foreground">
            {groupBook.author}
          </div>
          <div className="text-sm text-muted-foreground">
            {groupBook.pages} стр.
          </div>
          <p className="text-sm text-muted-foreground">
            {groupBook.description}
          </p>
        </div>
      </div>

      <div className="mt-2 min-h-[20vh] w-full rounded-xl border bg-neutral-100/50 p-4 dark:bg-neutral-900/50">
        <div className="flex items-center gap-2 text-muted-foreground">
          <BarChartHorizontalBig className="size-4" />
          Статистика
        </div>
        <div className="mt-2 flex flex-col gap-2">
          <div className="flex justify-between">
            <div className="flex flex-col">
              <div className="text-xl">Читающих участников</div>
              <div className="text-sm text-muted-foreground">
                Участников, добавивших себе эту книгу
              </div>
            </div>
            <div className="flex flex-col items-end">
              <div className="text-xl font-bold">
                {readingPercent.toFixed(1)}%
              </div>
              <div className="text-sm text-muted-foreground">
                {activeMemberBooks.length}/{group.members.length}
              </div>
            </div>
          </div>
          <Progress value={readingPercent} />
        </div>
        <div className="mt-2 flex flex-col gap-2">
          <div className="flex justify-between">
            <div className="flex flex-col">
              <div className="text-xl">Прочитавших участников</div>
              <div className="text-sm text-muted-foreground">
                Участников, полностью прочитавших эту книгу
              </div>
            </div>
            <div className="flex flex-col items-end">
              <div className="text-xl font-bold">
                {completedPercent.toFixed(1)}%
              </div>
              <div className="text-sm text-muted-foreground">
                {completedCount}/{group.members.length}
              </div>
            </div>
          </div>
          <Progress value={completedPercent} />
        </div>
        <div className="mt-2 flex flex-col">
          {rating.map((member, i) => {
            const rawSavedBook = memberBooksByUserId.get(member.userId);
            const canSeeDescription =
              currentMember!.role !== GroupMemberRole.MEMBER ||
              currentMember!.userId === member.userId;
            const savedBook = rawSavedBook
              ? {
                  pages: rawSavedBook.pages,
                  descriptionChanged:
                    rawSavedBook.description !== groupBook.description,
                  description: canSeeDescription
                    ? rawSavedBook.description
                    : null,
                }
              : undefined;

            return (
              <MemberInfo
                key={member.userId}
                currentMember={currentMember!}
                member={member}
                i={i}
                groupBook={{
                  pages: groupBook.pages,
                  description: groupBook.description,
                }}
                group={{ id: group.id }}
                pages={ratingDict[member.userId]}
                isCompleted={
                  rawSavedBook ? isBookComplete(rawSavedBook) : false
                }
                savedBook={savedBook}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
