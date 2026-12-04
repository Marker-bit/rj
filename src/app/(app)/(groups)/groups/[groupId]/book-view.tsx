"use client";

import type { Group, GroupBook } from "@/generated/prisma/browser";
import { z } from "zod";
import { apiFetch } from "@/lib/api-fetch";
import { BookOpen, Minus, Plus } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Loader } from "@/components/ui/loader";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { isRenderableImageSrc } from "@/lib/image-url";
import { declOfNum } from "@/lib/utils";
import { MoreActions } from "./more-actions";
import RemoveBookDialog from "./remove-book-dialog";
import { revalidate } from "@/lib/actions/revalidate";

export function GroupBookView({
  groupBook,
  canManageBooks,
}: {
  groupBook: GroupBook & {
    group: Group;
    readersCount: number;
    myBook: {
      id: string;
      title: string;
      readEvents: { pagesRead: number }[];
    } | null;
  };
  canManageBooks: boolean;
}) {
  const [loading, setLoading] = useState(false);
  const [removeDialogOpen, setRemoveDialogOpen] = useState(false);
  const router = useRouter();

  const book = groupBook.myBook ?? undefined;

  const addBook = async () => {
    if (loading) return;
    setLoading(true);
    try {
      const data = z
        .object({ id: z.string().min(1) })
        .parse(
          await apiFetch<unknown>(
            `/api/groups/${groupBook.groupId}/books/${groupBook.id}/own`,
            { method: "POST", type: "json" },
          ),
        );
      void revalidate("groups");
      toast("Книга добавлена", {
        description: "Теперь вы можете читать ее",
        action: {
          onClick: () => router.push(`/books/${data.id}`),
          label: "Перейти",
        },
      });
    } catch {
      toast.error("Не удалось добавить книгу");
    } finally {
      setLoading(false);
    }
  };

  const deleteBook = async () => {
    if (!book || loading) return;
    if (book.readEvents.length > 0) {
      setRemoveDialogOpen(true);
      return;
    }
    setLoading(true);
    try {
      const result = await apiFetch<unknown>(
        `/api/groups/${groupBook.groupId}/books/${groupBook.id}/own`,
        { method: "DELETE", type: "json" },
      );
      z.object({ success: z.literal(true) }).parse(result);
      void revalidate("groups");
    } catch {
      toast.error("Не удалось удалить книгу");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      key={groupBook.id}
      className="flex items-center gap-2 rounded-xl p-2 transition-all hover:bg-muted/10"
    >
      {groupBook.coverUrl && isRenderableImageSrc(groupBook.coverUrl) && (
        <Image
          src={groupBook.coverUrl}
          alt={`Обложка книги «${groupBook.title}»`}
          width={500}
          height={500}
          className="h-32 w-auto rounded-md"
        />
      )}
      <div className="flex flex-col gap-1">
        <div className="text-xl font-bold">{groupBook.title}</div>
        <div className="-mt-1 text-sm text-zinc-500">{groupBook.author}</div>
        <div className="-mt-1 text-sm text-zinc-500">
          {groupBook.pages} стр.
        </div>
        <div className="-mt-1 text-sm text-zinc-500">
          {groupBook.readersCount === 0 ? "Нет" : groupBook.readersCount}{" "}
          {declOfNum(groupBook.readersCount, [
            "читатель",
            "читателя",
            "читателей",
          ])}
        </div>
        <div className="-mt-1 text-sm text-zinc-500">
          {groupBook.description}
        </div>
      </div>
      <div className="ml-auto flex gap-1">
        {book && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                size="icon"
                variant="ghost"
                className="size-fit p-1 max-sm:hidden"
                asChild
              >
                <Link href={`/books/${book.id}`}>
                  <BookOpen className="size-4" />
                </Link>
              </Button>
            </TooltipTrigger>
            <TooltipContent>Показать книгу</TooltipContent>
          </Tooltip>
        )}

        {!book ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                size="icon"
                variant="ghost"
                className="size-fit p-1 max-sm:hidden"
                disabled={loading}
                onClick={async () => {
                  await addBook();
                }}
              >
                {loading ? (
                  <Loader className="size-4" />
                ) : (
                  <Plus className="size-4" />
                )}
              </Button>
            </TooltipTrigger>
            <TooltipContent>Добавить себе книгу</TooltipContent>
          </Tooltip>
        ) : (
          <>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-fit p-1 max-sm:hidden"
                  disabled={loading}
                  onClick={async () => {
                    await deleteBook();
                  }}
                >
                  {loading ? (
                    <Loader className="size-4" />
                  ) : (
                    <Minus className="size-4" />
                  )}
                </Button>
              </TooltipTrigger>
              <TooltipContent>Удалить у себя книгу</TooltipContent>
            </Tooltip>
            <RemoveBookDialog
              open={removeDialogOpen}
              setOpen={setRemoveDialogOpen}
              groupBook={groupBook}
              book={book}
            />
          </>
        )}
        <MoreActions
          canManageBooks={canManageBooks}
          book={groupBook}
          addedBook={book}
          addBook={addBook}
          deleteBook={deleteBook}
        />
      </div>
    </div>
  );
}
