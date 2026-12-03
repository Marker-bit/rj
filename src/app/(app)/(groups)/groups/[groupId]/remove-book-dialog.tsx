"use client";

import type { GroupBook } from "@/generated/prisma/browser";
import { z } from "zod";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { apiFetch } from "@/lib/api-fetch";
import { declOfNum } from "@/lib/utils";
import { revalidate } from "@/lib/actions/revalidate";

export default function RemoveBookDialog({
  open,
  setOpen,
  groupBook,
  book,
}: {
  open: boolean;
  setOpen: (b: boolean) => void;
  groupBook: GroupBook;
  book: { readEvents: { pagesRead: number }[]; title: string };
}) {
  const pagesRead = book.readEvents[0]?.pagesRead ?? 0;

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={setOpen}
      title="Удалить книгу"
      description={`Вы уверены, что хотите удалить книгу ${groupBook.title} (вы прочитали ${pagesRead} ${declOfNum(pagesRead, ["страницу", "страницы", "страниц"])})? Это действие невозможно отменить. Книга будет удалена из ваших книг, не из группы.`}
      onConfirm={async () => {
        try {
          const result = await apiFetch<unknown>(
            `/api/groups/${groupBook.groupId}/books/${groupBook.id}/own`,
            { method: "DELETE", type: "json" },
          );
          z.object({ success: z.literal(true) }).parse(result);
          setOpen(false);
          void revalidate("groups");
        } catch {
          toast.error("Не удалось удалить книгу");
        }
      }}
    />
  );
}
