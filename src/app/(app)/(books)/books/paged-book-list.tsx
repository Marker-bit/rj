"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BookOrderSelect } from "@/components/book/book-order-select";
import {
  BookSearchInput,
  BookSearchStatus,
  BooksNotFound,
} from "@/components/book/book-search";
import { BookView } from "@/components/book/book-view";
import { Button } from "@/components/ui/button";
import { useSavedBookOrder } from "@/hooks/use-book-order";
import { useBookSearch } from "@/hooks/use-book-search";
import type { Book } from "@/lib/api-types";
import { sortBooks, type BookListOrder } from "@/lib/book-order";
import { pinBook } from "@/lib/pin-book";

const pageSize = 20;

const lists = {
  // Every finished book is at 100%, so sorting by progress would do nothing.
  history: {
    storageKey: "historyOrderBy",
    orders: ["activity", "oldest", "title"],
  },
  archive: {
    storageKey: "archiveOrderBy",
    orders: ["activity", "oldest", "title", "percent"],
  },
} satisfies Record<string, { storageKey: string; orders: BookListOrder[] }>;

export function PagedBookList({
  books,
  list,
  bookReadId,
}: {
  books: Book[];
  list: keyof typeof lists;
  bookReadId?: string;
}) {
  const { storageKey, orders } = lists[list];
  const [sort, setSort] = useSavedBookOrder<BookListOrder>(
    storageKey,
    orders,
    "activity",
  );
  const [searchText, setSearchText] = useState("");
  const [visibleCount, setVisibleCount] = useState(pageSize);
  // The requested book stays on top until the user searches or re-sorts, so it
  // is on the first page whatever its date and the saved sort are.
  const [pinnedId, setPinnedId] = useState(bookReadId);
  // Its dialog opens only on the first mount, not each time the card remounts
  // after being searched out of the list.
  const [autoOpenId, setAutoOpenId] = useState(bookReadId);
  useEffect(() => setAutoOpenId(undefined), []);

  const sortedBooks = useMemo(() => sortBooks(books, sort), [books, sort]);
  const foundBooks = useBookSearch(sortedBooks, searchText);
  const orderedBooks = pinBook(foundBooks, pinnedId);
  const hasMore = visibleCount < orderedBooks.length;

  function startOver() {
    setPinnedId(undefined);
    setVisibleCount(pageSize);
  }

  function search(value: string) {
    setSearchText(value);
    startOver();
  }

  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const end = endRef.current;
    // Without an observer the button below still loads the next page.
    if (!end || !hasMore || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        observer.disconnect();
        setVisibleCount((count) => count + pageSize);
      },
      { rootMargin: "0px 0px 320px" },
    );
    observer.observe(end);
    return () => observer.disconnect();
  }, [hasMore, visibleCount]);

  return (
    <div className="flex flex-col gap-2">
      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
        <BookSearchInput value={searchText} onChange={search} />
        <div className="w-full sm:w-[50%] md:w-[30%]">
          <BookOrderSelect
            sort={sort}
            options={orders}
            onChange={(value) => {
              setSort(value);
              startOver();
            }}
          />
        </div>
      </div>
      {searchText.trim() !== "" && (
        <BookSearchStatus
          shown={foundBooks.length}
          total={books.length}
          onReset={() => search("")}
        />
      )}
      {foundBooks.length === 0 && <BooksNotFound />}
      {orderedBooks.slice(0, visibleCount).map((book) => (
        <BookView
          key={book.id}
          book={book}
          history={list === "history"}
          initialReadOpen={book.id === autoOpenId}
        />
      ))}
      {hasMore && (
        <div ref={endRef} className="flex justify-center">
          <Button
            variant="outline"
            onClick={() => setVisibleCount((count) => count + pageSize)}
          >
            Показать ещё
          </Button>
        </div>
      )}
    </div>
  );
}
