"use client";

import { BookMinus, BookOpen, BookOpenCheck, Calendar } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { BookOrderSelect } from "@/components/book/book-order-select";
import {
  BookSearchInput,
  BookSearchStatus,
  BooksNotFound,
} from "@/components/book/book-search";
import { BookView } from "@/components/book/book-view";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useBookOrder } from "@/hooks/use-book-order";
import { useBookSearch } from "@/hooks/use-book-search";
import { sortBooks } from "@/lib/book-order";
import type { Book } from "@/lib/api-types";
import { getReadingState } from "@/lib/reading-events";

type StatusFilter = "all" | "planned" | "reading" | "finished";

function getBookStatus(book: Book): Exclude<StatusFilter, "all"> {
  const { latest, progressPages } = getReadingState(book.readEvents);
  if (!latest) return "planned";
  return progressPages >= book.pages ? "finished" : "reading";
}

export function BookList({ books }: { books: Book[] }) {
  const [notStarted, _setNotStarted] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [sort, setSort] = useBookOrder();
  const [statusFilter, _setStatusFilter] = useState<StatusFilter>("all");

  useEffect(() => {
    const localStorageNotStarted = localStorage.getItem("notStarted");
    const localStorageStatusFilter = localStorage.getItem("bookStatusFilter");
    if (localStorageNotStarted) {
      _setNotStarted(JSON.parse(localStorageNotStarted));
    }
    if (
      localStorageStatusFilter &&
      ["all", "planned", "reading", "finished"].includes(
        JSON.parse(localStorageStatusFilter),
      )
    ) {
      _setStatusFilter(JSON.parse(localStorageStatusFilter));
    }
  }, []);

  function setNotStarted(value: boolean) {
    localStorage.setItem("notStarted", JSON.stringify(value));
    _setNotStarted(value);
  }

  function setStatusFilter(value: string) {
    const nextStatus = value as StatusFilter;
    localStorage.setItem("bookStatusFilter", JSON.stringify(nextStatus));
    _setStatusFilter(nextStatus);
  }

  const statusCounts = useMemo(
    () =>
      books.reduce(
        (counts, book) => {
          counts[getBookStatus(book)] += 1;
          return counts;
        },
        {
          all: books.length,
          planned: 0,
          reading: 0,
          finished: 0,
        },
      ),
    [books],
  );

  const filteredBooks = useMemo(() => {
    let nextBooks = books;

    if (notStarted) {
      nextBooks = nextBooks.filter((book: Book) => {
        return book.readEvents.length !== 0;
      });
    }

    if (statusFilter !== "all") {
      nextBooks = nextBooks.filter(
        (book: Book) => getBookStatus(book) === statusFilter,
      );
    }

    return nextBooks;
  }, [books, notStarted, statusFilter]);

  const sortedBooks = useMemo(
    () => sortBooks(filteredBooks, sort),
    [filteredBooks, sort],
  );

  const booksForRender = useBookSearch(sortedBooks, searchText);
  const filtersActive = notStarted || statusFilter !== "all";

  return (
    <div>
      <div className="flex flex-col gap-2">
        <div className="grid md:grid-cols-2 gap-2">
          {/* <div className="border-input has-data-[state=checked]:border-primary/50 relative flex w-full items-start gap-2 rounded-md border p-4 shadow-xs outline-none">
            <Checkbox
              id="readBooks"
              aria-describedby="readBooks-description"
              checked={readBooks}
              onCheckedChange={setReadBooks}
            />
            <div className="grid grow gap-2">
              <Label htmlFor="readBooks">Скрывать прочитанные книги</Label>
              <p
                id="readBooks-description"
                className="text-muted-foreground text-xs"
              >
                Включите, чтобы прочитанные вами книги не отображались в списке.
              </p>
            </div>
          </div> */}
          <label
            htmlFor="notStarted"
            className="border-input has-data-[state=checked]:border-primary/50 relative flex w-full items-start gap-2 rounded-md border p-4 shadow-xs outline-none select-none"
          >
            <Checkbox
              id="notStarted"
              aria-describedby="notStarted-description"
              checked={notStarted}
              onCheckedChange={setNotStarted}
            />
            <div className="grid grow gap-2">
              <div className="text-sm font-medium leading-none">
                Скрывать неначатые книги
              </div>
              <p
                id="notStarted-description"
                className="text-muted-foreground text-xs"
              >
                Включите, чтобы книги без прочитанных страниц не отображались в
                списке.
              </p>
            </div>
          </label>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <BookSearchInput value={searchText} onChange={setSearchText} />
          <div className="group relative w-full sm:w-[50%] md:w-[30%]">
            <label
              htmlFor="status"
              className="bg-background text-foreground absolute start-1 top-0 z-10 block -translate-y-1/2 px-2 text-xs font-medium group-has-disabled:opacity-50"
            >
              Статус
            </label>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger
                id="status"
                className="[&>span_svg]:text-muted-foreground [&>span]:flex [&>span]:items-center [&>span]:gap-2 [&>span_svg]:shrink-0 w-full"
              >
                <SelectValue placeholder="Статус" />
              </SelectTrigger>
              <SelectContent className="[&_*[role=option]>span>svg]:text-muted-foreground [&_*[role=option]>span]:flex [&_*[role=option]>span]:gap-2 [&_*[role=option]>span>svg]:shrink-0">
                <SelectItem value="all">
                  <BookMinus size={16} aria-hidden="true" />
                  <span className="truncate">Все книги</span>
                </SelectItem>
                <SelectItem value="planned">
                  <Calendar size={16} aria-hidden="true" />
                  <span className="truncate">Запланированные</span>
                </SelectItem>
                <SelectItem value="reading">
                  <BookOpen size={16} aria-hidden="true" />
                  <span className="truncate">Читаю</span>
                </SelectItem>
                <SelectItem value="finished">
                  <BookOpenCheck size={16} aria-hidden="true" />
                  <span className="truncate">Прочитанные</span>
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="w-full sm:w-[50%] md:w-[30%]">
            <BookOrderSelect sort={sort} onChange={setSort} />
          </div>
        </div>

        {(searchText.trim() !== "" || filtersActive) && (
          <BookSearchStatus
            shown={booksForRender.length}
            total={books.length}
            onReset={() => {
              setSearchText("");
              setNotStarted(false);
              setStatusFilter("all");
            }}
          >
            {statusFilter !== "all" && (
              <Badge variant="secondary">
                {statusFilter === "planned" &&
                  `Запланированные: ${statusCounts.planned}`}
                {statusFilter === "reading" && `Читаю: ${statusCounts.reading}`}
                {statusFilter === "finished" &&
                  `Прочитанные: ${statusCounts.finished}`}
              </Badge>
            )}
          </BookSearchStatus>
        )}
        {books.length === 0 && (
          <div className="flex items-center gap-2 rounded-xl border p-2 text-xl">
            <BookMinus className="size-10" />
            <div className="flex flex-col">
              <div>Нет книг</div>
            </div>
          </div>
        )}
        {books.length > 0 && booksForRender.length === 0 && <BooksNotFound />}
        {booksForRender.map((book: Book) => (
          <BookView book={book} key={book.id} />
        ))}
      </div>
    </div>
  );
}
