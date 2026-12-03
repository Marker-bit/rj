"use client";

import { useEffect, useMemo, useState } from "react";

/** Searches by title or author, keeping the order of the given books. */
export function useBookSearch<T extends { title: string; author: string }>(
  books: T[],
  searchText: string,
): T[] {
  const [FuseClass, setFuseClass] = useState<
    typeof import("fuse.js").default | null
  >(null);

  const fuse = useMemo(
    () =>
      FuseClass
        ? new FuseClass(books, {
            keys: ["title", "author"],
            shouldSort: false,
          })
        : null,
    [FuseClass, books],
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

  return useMemo(() => {
    const trimmedSearch = searchText.trim();
    return trimmedSearch === ""
      ? books
      : fuse
        ? fuse.search(trimmedSearch).map((result) => result.item)
        : books.filter((book) => {
            const query = trimmedSearch.toLowerCase();
            return (
              book.title.toLowerCase().includes(query) ||
              book.author.toLowerCase().includes(query)
            );
          });
  }, [fuse, searchText, books]);
}
