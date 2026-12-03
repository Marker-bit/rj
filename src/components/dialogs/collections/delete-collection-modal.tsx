"use client";

import { Trash } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { deleteCollection } from "@/lib/actions/collections";
import { declOfNum } from "@/lib/utils";

export function DeleteCollectionModal({
  open,
  setOpen,
  collection,
  onDeleted,
}: {
  open: boolean;
  setOpen: (v: boolean) => void;
  collection: { id: string; name: string; bookCount: number };
  onDeleted: () => void;
}) {
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={setOpen}
      title="Удалить коллекцию?"
      description={`Коллекция «${collection.name}» будет удалена. Её ${collection.bookCount} ${declOfNum(collection.bookCount, ["книга", "книги", "книг"])} останутся в библиотеке.`}
      icon={<Trash />}
      onConfirm={async () => {
        try {
          const res = await deleteCollection(collection.id);
          if (res.error) {
            toast.error(res.error);
            return;
          }
          toast.success(res.message);
          setOpen(false);
          onDeleted();
        } catch {
          toast.error("Не удалось удалить коллекцию");
        }
      }}
    />
  );
}
