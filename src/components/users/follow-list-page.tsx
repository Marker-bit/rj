import { ChevronLeft, UserX } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { SimpleTooltip } from "@/components/ui/simple-tooltip";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { FriendView } from "@/components/users/friend-view";
import { db } from "@/lib/db";
import { validateRequest } from "@/lib/server-validate-request";
import { publicUserSelect } from "@/lib/user-select";

const copy = {
  followers: {
    title: "Подписчики",
    other: { href: "/friends", label: "Подписки" },
    empty: "У вас нет подписчиков",
    hint: "Подписчики появятся здесь.",
  },
  following: {
    title: "Подписки",
    other: { href: "/followers", label: "Подписчики" },
    empty: "У вас нет подписок",
    hint: "Подписки появятся, когда вы откроете профиль читателя.",
  },
};

/** The signed-in user's followers or the people they follow. */
export async function FollowListPage({
  kind,
}: {
  kind: "followers" | "following";
}) {
  const { user } = await validateRequest();
  if (!user) {
    redirect("/auth/login");
  }
  const friends = await db.user.findMany({
    where:
      kind === "followers"
        ? { follower: { some: { secondId: user.id } } }
        : { following: { some: { firstId: user.id } } },
    select: {
      ...publicUserSelect,
      following: { select: { firstId: true } },
    },
  });
  const text = copy[kind];

  return (
    <div>
      <div className="m-2 flex items-center gap-2 text-3xl font-bold">
        <SimpleTooltip text="Назад">
          <Link href="/home" aria-label="Назад">
            <Button variant="ghost" size="icon">
              <ChevronLeft className="size-8" />
            </Button>
          </Link>
        </SimpleTooltip>
        {text.title}
        <Button variant="ghost" asChild>
          <Link href={text.other.href} className="ml-auto">
            {text.other.label}
          </Link>
        </Button>
      </div>
      <div className="p-3">
        <div className="flex flex-col gap-2">
          {friends.length === 0 && (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <UserX />
                </EmptyMedia>
                <EmptyTitle>{text.empty}</EmptyTitle>
                <EmptyDescription>{text.hint}</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button asChild variant="outline">
                  <Link href="/groups">К группам</Link>
                </Button>
              </EmptyContent>
            </Empty>
          )}

          {friends.map(({ following, ...friend }) => (
            <FriendView
              key={friend.id}
              friend={friend}
              following={
                kind === "following" ||
                following.some((f) => f.firstId === user.id)
              }
            />
          ))}
        </div>
      </div>
    </div>
  );
}
