"use client";

import { BookMinus, BookOpen, Calendar, SearchIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { BookOrderSelect } from "@/components/book/book-order-select";
import { BookView } from "@/components/book/book-view";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useBookOrder } from "@/hooks/use-book-order";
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
  const [FuseClass, setFuseClass] = useState<
    typeof import("fuse.js").default | null
  >(null);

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

  const fuse = useMemo(
    () =>
      FuseClass
        ? new FuseClass(sortedBooks, {
            keys: ["title", "author"],
            shouldSort: false,
          })
        : null,
    [FuseClass, sortedBooks],
  );

  useEffect(() => {
    if (searchText.trim() === "" || FuseClass) {
      return;
    }

    let cancelled = false;
    void import("fuse.js").then((mod) => {
      if (!cancelled) {
        setFuseClass(() => mod.default);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [searchText, FuseClass]);

  const booksForRender = useMemo(() => {
    const trimmedSearch = searchText.trim();
    return trimmedSearch === ""
      ? sortedBooks
      : fuse
        ? fuse.search(trimmedSearch).map((result) => result.item)
        : sortedBooks.filter((book) => {
            const query = trimmedSearch.toLowerCase();
            return (
              book.title.toLowerCase().includes(query) ||
              book.author.toLowerCase().includes(query)
            );
          });
  }, [fuse, searchText, sortedBooks]);
  const filtersActive = statusFilter !== "all";

  return (
    <div>
      <div className="flex flex-col gap-2">
        <div className="flex flex-col sm:flex-row gap-2">
          <form
            className="relative w-full"
            onSubmit={(event) => {
              event.preventDefault();
              document.getElementById("book-search")?.blur();
            }}
          >
            <Label htmlFor="book-search" className="sr-only">
              Поиск по книгам
            </Label>
            <Input
              id="book-search"
              className="peer ps-9 pe-9"
              placeholder="Поиск по названию или автору..."
              type="search"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
            />
            <div className="text-muted-foreground pointer-events-none absolute inset-y-0 start-0 flex items-center justify-center ps-3 peer-disabled:opacity-50">
              <SearchIcon size={16} />
            </div>
          </form>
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
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" role="status" aria-live="polite">
              Показано {booksForRender.length} из {books.length}
            </Badge>
            {statusFilter !== "all" && (
              <Badge variant="secondary">
                {statusFilter === "planned" &&
                  `Запланированные: ${statusCounts.planned}`}
                {statusFilter === "reading" && `Читаю: ${statusCounts.reading}`}
              </Badge>
            )}
            <Button
              variant="outline"
              onClick={() => {
                setSearchText("");
                setStatusFilter("all");
              }}
              className="md:w-fit"
            >
              Сбросить фильтры
            </Button>
          </div>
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
          <div className="flex items-center gap-3 rounded-xl border p-4">
            <BookMinus className="size-8 text-muted-foreground" />
            <div className="flex flex-col">
              <div className="font-medium">Ничего не найдено</div>
              <div className="text-sm text-muted-foreground">
                Попробуйте изменить поиск или сбросить фильтры. Прочитанные
                книги находятся в{" "}
                <Link
                  href="/books/history"
                  className="underline underline-offset-4"
                >
                  истории
                </Link>
                .
              </div>
            </div>
          </div>
        )}
        {booksForRender.map((book: Book) => (
          <BookView book={book} key={book.id} />
        ))}
      </div>
    </div>
  );
}
