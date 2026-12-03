import { ArchiveIcon, HistoryIcon } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { fetchBooks } from "@/lib/books";
import { requireUser } from "@/lib/require-user";
import { PagedBookList } from "./paged-book-list";

const shelves = {
  archive: {
    Icon: ArchiveIcon,
    title: "Архив",
    lead: "Здесь хранятся все книги, которые вы отложили в архив.",
    empty: "Книги, отложенные в архив, появятся здесь.",
  },
  history: {
    Icon: HistoryIcon,
    title: "История",
    lead: "Здесь хранятся все ваши прочитанные книги.",
    empty: "Прочитанные книги появятся здесь.",
  },
};

/** The archive or reading-history list of the signed-in user's books. */
export async function ShelfPage({
  list,
  searchParams,
}: {
  list: keyof typeof shelves;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { Icon, title, lead, empty } = shelves[list];
  const user = await requireUser();

  const books = await fetchBooks(
    user.id,
    list === "archive" ? { archive: true } : { history: true },
  );
  const { bookReadId } = await searchParams;

  return (
    <div className="flex flex-col gap-2 p-2">
      <h1 className="text-3xl font-bold mb-2">{title}</h1>
      <p className="text-muted-foreground text-sm">{lead}</p>
      {books.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Icon />
            </EmptyMedia>
            <EmptyTitle>Пока нет книг</EmptyTitle>
            <EmptyDescription>{empty}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button asChild variant="outline">
              <Link href="/books">К списку книг</Link>
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <PagedBookList
          books={books}
          list={list}
          bookReadId={typeof bookReadId === "string" ? bookReadId : undefined}
        />
      )}
    </div>
  );
}
