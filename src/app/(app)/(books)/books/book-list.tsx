"use client";

import { BookMinus, BookOpen, Calendar } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { BookOrderSelect } from "@/components/book/book-order-select";
import {
  BookSearchInput,
  BookSearchStatus,
  BooksNotFound,
} from "@/components/book/book-search";
import { BookView } from "@/components/book/book-view";
import { Badge } from "@/components/ui/badge";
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

// Finished books live in History, so this list only holds planned and
// in-progress books.
type StatusFilter = "all" | "planned" | "reading";
const statusFilters: readonly StatusFilter[] = ["all", "planned", "reading"];
const STATUS_FILTER_KEY = "bookStatusFilter";
// Removed "hide not started books" checkbox; it is now the "reading" status.
const LEGACY_NOT_STARTED_KEY = "notStarted";

function getBookStatus(book: Book): Exclude<StatusFilter, "all"> {
  return getReadingState(book.readEvents).latest ? "reading" : "planned";
}

function readStoredStatusFilter(): StatusFilter | null {
  try {
    const stored = localStorage.getItem(STATUS_FILTER_KEY);
    const status = stored === null ? null : JSON.parse(stored);
    if (statusFilters.includes(status)) return status;
    if (localStorage.getItem(LEGACY_NOT_STARTED_KEY) === "true") {
      return "reading";
    }
  } catch {
    // Storage can be blocked or hold malformed JSON; fall back to the default.
  }
  return null;
}

export function BookList({ books }: { books: Book[] }) {
  const [searchText, setSearchText] = useState("");
  const [sort, setSort] = useBookOrder();
  const [statusFilter, _setStatusFilter] = useState<StatusFilter>("all");

  useEffect(() => {
    const stored = readStoredStatusFilter();
    if (stored) setStatusFilter(stored);
  }, []);

  function setStatusFilter(value: string) {
    const nextStatus = statusFilters.includes(value as StatusFilter)
      ? (value as StatusFilter)
      : "all";
    try {
      localStorage.setItem(STATUS_FILTER_KEY, JSON.stringify(nextStatus));
      localStorage.removeItem(LEGACY_NOT_STARTED_KEY);
    } catch {
      // The filter still applies for this visit.
    }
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
        },
      ),
    [books],
  );

  const filteredBooks = useMemo(() => {
    return statusFilter === "all"
      ? books
      : books.filter((book: Book) => getBookStatus(book) === statusFilter);
  }, [books, statusFilter]);

  const sortedBooks = useMemo(
    () => sortBooks(filteredBooks, sort),
    [filteredBooks, sort],
  );

  const booksForRender = useBookSearch(sortedBooks, searchText);
  const filtersActive = statusFilter !== "all";

  return (
    <div>
      <div className="flex flex-col gap-2">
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
              setStatusFilter("all");
            }}
          >
            {statusFilter !== "all" && (
              <Badge variant="secondary">
                {statusFilter === "planned" &&
                  `Запланированные: ${statusCounts.planned}`}
                {statusFilter === "reading" && `Читаю: ${statusCounts.reading}`}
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
        {books.length > 0 && booksForRender.length === 0 && (
          <BooksNotFound>
            {" "}
            Прочитанные книги находятся в{" "}
            <Link
              href="/books/history"
              className="underline underline-offset-4"
            >
              истории
            </Link>
            .
          </BooksNotFound>
        )}
        {booksForRender.map((book: Book) => (
          <BookView book={book} key={book.id} />
        ))}
      </div>
    </div>
  );
}
