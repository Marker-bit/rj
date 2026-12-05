import type { ReadEvent } from "@/generated/prisma/client";
import { Users } from "lucide-react";
import Link from "next/link";
import type { ReactElement } from "react";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { clampPage } from "@/lib/clamp-page";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/require-user";
import { publicUserSelect } from "@/lib/user-select";
import type { PublicUser } from "@/lib/user-types";
import Event from "./event";
import EventRepeat from "./event-repeat";
import Pagination from "./pagination";

export default async function Page(props: {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const searchParams = await props.searchParams;
  const user = await requireUser();
  const pageSize = 20;
  const where = {
    book: {
      user: {
        following: {
          some: {
            firstId: user.id,
          },
        },
        hideActivity: false,
      },
    },
  };
  const { fullCount, page, activity } = await db.$transaction(
    async (tx) => {
      const count = await tx.readEvent.count({ where });
      const totalPages = Math.ceil(count / pageSize);
      const clampedPage = clampPage(searchParams?.page, totalPages);
      const rows =
        count === 0
          ? []
          : await tx.readEvent.findMany({
              where,
              include: {
                book: {
                  select: {
                    id: true,
                    title: true,
                    author: true,
                    pages: true,
                    coverUrl: true,
                    user: { select: publicUserSelect },
                  },
                },
              },
              orderBy: {
                readAt: "desc",
              },
              skip: (clampedPage - 1) * pageSize,
              take: pageSize,
            });
      return { fullCount: count, page: clampedPage, activity: rows };
    },
    { isolationLevel: "RepeatableRead" },
  );
  const totalPages = Math.ceil(fullCount / pageSize);
  type ActivityEvent = ReadEvent & {
    book: {
      id: string;
      title: string;
      author: string;
      pages: number;
      coverUrl: string | null;
      user: PublicUser;
    };
  };
  const components: ReactElement<any>[] = [];
  let tempArray: ActivityEvent[] = [];

  activity.forEach((event, index) => {
    tempArray.push(event);
    // Check if the current event's type does not match the next event's type or if it's the last event
    if (
      index === activity.length - 1 ||
      event.bookId !== activity[index + 1].bookId
    ) {
      if (tempArray.length > 1) {
        components.push(<EventRepeat key={event.id} events={tempArray} />);
      } else {
        components.push(<Event key={event.id} event={tempArray[0]} />);
      }
      tempArray = []; // Reset tempArray for the next sequence
    }
  });

  if (fullCount === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Users />
          </EmptyMedia>
          <EmptyTitle>Пока здесь пусто</EmptyTitle>
          <EmptyDescription>
            Активность появится, когда вы подпишетесь на читателей.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button asChild variant="outline">
            <Link href="/groups">Найти читателей в группах</Link>
          </Button>
        </EmptyContent>
      </Empty>
    );
  }

  return (
    <div className="mb-[15vh] flex flex-col gap-2 p-2">
      {components}
      <Pagination currentPage={page} totalPages={totalPages} />
    </div>
  );
}
