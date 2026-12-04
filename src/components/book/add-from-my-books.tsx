"use client";

import { Loader, Plus, Search } from "lucide-react";
import Image from "next/image";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "../ui/button";
import { SimpleTooltip } from "../ui/simple-tooltip";
import { DialogDescription, DialogHeader, DialogTitle } from "../ui/dialog";
import { DrawerDialog } from "../ui/drawer-dialog";
import { useBookOrder } from "@/hooks/use-book-order";
import { getBooks } from "@/lib/actions/books";
import { sortBooks } from "@/lib/book-order";
import type { Book } from "@/lib/api-types";
import { revalidate } from "@/lib/actions/revalidate";
import { isRenderableImageSrc } from "@/lib/image-url";

export function AddFromMyBooks({
  groupId,
  open,
  setOpen,
}: {
  groupId: string;
  open: boolean;
  setOpen: (open: boolean) => void;
}) {
  const [books, setBooks] = useState<Book[]>();
  const [bookLoadingId, setBookLoadingId] = useState<string>();
  const [search, setSearch] = useState("");

  const [sort] = useBookOrder();

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void getBooks()
      .then((nextBooks) => {
        if (!cancelled) {
          setBooks(nextBooks);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setBooks([]);
          toast.error("Не удалось загрузить книги");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const filteredBooks = (books ?? []).filter(
    (book) =>
      (book.title.toLowerCase().includes(search.toLowerCase()) ||
        book.author.toLowerCase().includes(search.toLowerCase())) &&
      book.groupBook?.groupId !== groupId,
  );

  return (
    <DrawerDialog open={open} onOpenChange={setOpen} className="min-w-[50vw]">
      <DialogHeader>
        <DialogTitle>Добавить книгу из своих</DialogTitle>
        <DialogDescription>
          Выберите книгу, которую хотите добавить в группу.
        </DialogDescription>
      </DialogHeader>
      {books === undefined && (
        <div className="flex h-[30vh] items-center justify-center">
          <Loader className="size-8 animate-spin" />
        </div>
      )}
      <div className="flex items-center gap-2 rounded-xl border p-2">
        <Search className="size-4 text-muted-foreground" />
        <input
          className="w-full bg-transparent outline-hidden"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Поиск"
        />
      </div>
      {books !== undefined && filteredBooks.length === 0 && (
        <p className="rounded-2xl border border-dashed p-4 text-center text-sm text-muted-foreground">
          {books.length === 0 ? "У вас пока нет книг." : "Ничего не найдено."}
        </p>
      )}
      {sortBooks(filteredBooks, sort).map((book) => (
        <div
          key={book.id}
          className="flex items-center gap-2 rounded-xl p-2 transition-all hover:bg-muted/10"
        >
          {book.coverUrl && isRenderableImageSrc(book.coverUrl) && (
            <Image
              src={book.coverUrl}
              alt={`Обложка книги «${book.title}»`}
              width={500}
              height={500}
              className="h-20 w-auto rounded-md"
            />
          )}
          <div className="flex flex-col gap-1">
            <div className="text-xl font-bold">{book.title}</div>
            <div className="-mt-1 text-sm text-zinc-500">{book.author}</div>
            <div className="-mt-1 text-sm text-zinc-500">{book.pages} стр.</div>
            <div className="-mt-1 text-sm text-zinc-500">
              {book.description}
            </div>
          </div>
          <SimpleTooltip text="Добавить книгу в группу">
            <Button
              size="icon"
              variant="ghost"
              type="button"
              aria-label="Добавить книгу в группу"
              className="ml-auto size-fit p-1"
              disabled={bookLoadingId !== undefined}
              onClick={async () => {
                if (bookLoadingId !== undefined) return;
                setBookLoadingId(book.id);
                try {
                  const res = await fetch(
                    `/api/groups/${groupId}/add-own/${book.id}`,
                    {
                      method: "POST",
                    },
                  );
                  if (!res.ok) {
                    throw new Error("add-own failed");
                  }
                  setOpen(false);
                  void revalidate("books");
                  void revalidate("groups");
                } catch {
                  toast.error("Не удалось добавить книгу в группу");
                } finally {
                  setBookLoadingId(undefined);
                }
              }}
            >
              {bookLoadingId === book.id ? (
                <Loader className="size-4 animate-spin" />
              ) : (
                <Plus className="size-4" />
              )}
            </Button>
          </SimpleTooltip>
        </div>
      ))}
    </DrawerDialog>
  );
}
