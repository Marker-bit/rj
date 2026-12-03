"use client";

import type { Group, GroupBook } from "@/generated/prisma/browser";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { revalidate } from "@/lib/actions/revalidate";

export function DeleteGroupBookModal({
  open,
  setOpen,
  book,
}: {
  open: boolean;
  setOpen: (v: boolean) => void;
  book: GroupBook & { group: Group };
}) {
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={setOpen}
      title="Удалить книгу?"
      description={`Вы уверены, что хотите удалить книгу "${book.title}" из группы "${book.group.title}"? Это действие невозможно отменить.`}
      onConfirm={async () => {
        await fetch(`/api/groups/${book.group.id}/books/${book.id}`, {
          method: "DELETE",
        });
        setOpen(false);
        void revalidate("groups");
      }}
    />
  );
}
