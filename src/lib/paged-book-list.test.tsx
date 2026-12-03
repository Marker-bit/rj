// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { PagedBookList } from "@/app/(app)/(books)/books/paged-book-list";
import type { Book } from "@/lib/api-types";
import { sortBooks } from "./book-order";
import { pinBook } from "./pin-book";

// Like the real card, the mock reads initialReadOpen only when it mounts.
vi.mock("@/components/book/book-view", () => ({
  BookView: function MockBookView({
    book,
    initialReadOpen,
  }: {
    book: Book;
    initialReadOpen?: boolean;
  }) {
    const [open] = useState(initialReadOpen);
    return <div data-book={book.id} data-open={open || undefined} />;
  },
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

afterEach(() => {
  localStorage.clear();
});

function makeBook(id: string, title: string, day: number): Book {
  return {
    id,
    title,
    author: "",
    pages: 100,
    createdAt: new Date(Date.UTC(2026, 0, 1)),
    description: "",
    coverUrl: null,
    background: "NONE",
    status: "NONE",
    fields: [],
    userId: "reader",
    groupBookId: null,
    fromRecommendationId: null,
    readEvents: [
      { id, pagesRead: 100, readAt: new Date(Date.UTC(2026, 0, day)) },
    ],
    collections: [],
    groupBook: null,
    links: [],
  };
}

it("sorts by title and by oldest activity", () => {
  const books = [
    makeBook("b", "Том 10", 2),
    makeBook("c", "анна", 3),
    makeBook("a", "Том 2", 1),
  ];
  const ids = (list: Book[]) => list.map(({ id }) => id);

  expect(ids(sortBooks(books, "title"))).toEqual(["c", "a", "b"]);
  expect(ids(sortBooks(books, "oldest"))).toEqual(["a", "b", "c"]);
  expect(ids(sortBooks(books, "activity"))).toEqual(["c", "b", "a"]);
});

it("pins a book to the front only when it is in the list", () => {
  const books = [{ id: "a" }, { id: "b" }, { id: "c" }];

  expect(pinBook(books, "c")).toEqual([{ id: "c" }, { id: "a" }, { id: "b" }]);
  expect(pinBook(books, "missing")).toBe(books);
  expect(pinBook(books, undefined)).toBe(books);
});

it("pages a long list, searches all of it and opens a book once", async () => {
  // Newest first: 45, 44, ... 1.
  const books = Array.from({ length: 45 }, (_, index) =>
    makeBook(`${index + 1}`, `Книга №${index + 1}`, index + 1),
  );
  books[1] = { ...books[1]!, title: "Идиот" };
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);

  const rendered = () =>
    Array.from(container.querySelectorAll("[data-book]"), (row) =>
      row.getAttribute("data-book"),
    );
  const openBooks = () => container.querySelectorAll("[data-open]").length;
  const button = (label: string) =>
    Array.from(container.querySelectorAll("button")).find(
      (element) => element.textContent === label,
    );

  async function search(value: string) {
    const input = container.querySelector("input")!;
    await act(() => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }

  try {
    await act(() => {
      root.render(
        <PagedBookList books={books} list="history" bookReadId="3" />,
      );
    });
    expect(rendered()).toHaveLength(20);
    expect(rendered().slice(0, 3)).toEqual(["3", "45", "44"]);
    expect(openBooks()).toBe(1);

    await act(() => button("Показать ещё")!.click());
    expect(rendered()).toHaveLength(40);
    await act(() => button("Показать ещё")!.click());
    expect(rendered()).toHaveLength(45);
    expect(button("Показать ещё")).toBeUndefined();

    await search("идиот");
    expect(rendered()).toEqual(["2"]);
    expect(container.textContent).toContain("Показано 1 из 45");

    await search("щщщщ");
    expect(container.textContent).toContain("Ничего не найдено");

    await act(() => button("Сбросить фильтры")!.click());
    // Back to the first page, in date order, without reopening the dialog.
    expect(rendered()).toHaveLength(20);
    expect(rendered()[0]).toBe("45");
    await act(() => button("Показать ещё")!.click());
    await act(() => button("Показать ещё")!.click());
    expect(rendered()).toContain("3");
    expect(openBooks()).toBe(0);
  } finally {
    await act(() => root.unmount());
    container.remove();
  }
});
