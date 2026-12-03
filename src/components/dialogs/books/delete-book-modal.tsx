import type { Book } from "@/generated/prisma/client";
import { useMutation } from "@tanstack/react-query";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { deleteMutationOptions } from "@/lib/mutations/books";

export function DeleteBookModal({
  open,
  book,
  onOpenChange,
  onSuccess,
}: {
  open: boolean;
  book: Book;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}) {
  const options = deleteMutationOptions(book.id);
  const deleteMutation = useMutation({
    ...options,
    onSuccess: (...props) => {
      options.onSuccess?.(...props);
      onSuccess?.();
    },
  });

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Вы уверены?"
      description={`Вы удалите книгу "${book.title}" без возможности возврата.`}
      pending={deleteMutation.isPending}
      onConfirm={() => deleteMutation.mutate()}
    />
  );
}
