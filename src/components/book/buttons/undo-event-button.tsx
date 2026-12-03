import { useMutation } from "@tanstack/react-query";
import { Loader, Undo } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "../../ui/button";
import { SimpleTooltip } from "@/components/ui/simple-tooltip";
import { dateToString } from "@/lib/date";
import { undoEventMutationOptions } from "@/lib/mutations/books";

export function UndoEventButton({
  bookId,
  eventId,
  eventDate,
  onDone,
}: {
  bookId: string;
  eventId: string;
  eventDate: Date | string;
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const undoEventMutation = useMutation({
    ...undoEventMutationOptions(bookId, eventId),
    onSuccess: () => {
      setOpen(false);
      toast.success("Событие отменено");
      onDone();
    },
  });
  const label = dateToString(new Date(eventDate));

  return (
    <>
      <SimpleTooltip text="Отменить событие">
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={`Отменить событие от ${label}`}
          disabled={undoEventMutation.isPending}
          className="size-4 cursor-pointer"
          onClick={() => setOpen(true)}
        >
          {undoEventMutation.isPending ? <Loader /> : <Undo />}
        </Button>
      </SimpleTooltip>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Отменить событие?"
        description={`Событие от ${label} будет удалено. Это действие нельзя отменить.`}
        confirmLabel="Удалить событие"
        pending={undoEventMutation.isPending}
        onConfirm={() => undoEventMutation.mutate()}
      />
    </>
  );
}
