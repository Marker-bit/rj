"use client";

import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DrawerDialog } from "@/components/ui/drawer-dialog";
import { Spinner } from "@/components/ui/spinner";

/**
 * Destructive confirmation dialog. `onConfirm` reports its own errors; the
 * dialog only tracks that it is running and stays open until it settles.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Удалить",
  icon,
  pending: externalPending = false,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description: ReactNode;
  confirmLabel?: ReactNode;
  icon?: ReactNode;
  pending?: boolean;
  onConfirm: () => unknown;
}) {
  const [running, setRunning] = useState(false);
  const pending = running || externalPending;

  async function confirm() {
    if (pending) return;
    setRunning(true);
    try {
      await onConfirm();
    } catch {
      // onConfirm surfaces its own errors
    } finally {
      setRunning(false);
    }
  }

  return (
    <DrawerDialog
      open={open}
      onOpenChange={(value) => {
        if (!pending) onOpenChange(value);
      }}
    >
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      <div className="mt-2 flex gap-2 max-sm:flex-col md:ml-auto md:w-fit">
        <Button
          variant="outline"
          disabled={pending}
          onClick={() => onOpenChange(false)}
        >
          Отмена
        </Button>
        <Button variant="destructive" disabled={pending} onClick={confirm}>
          {pending ? <Spinner /> : icon}
          {confirmLabel}
        </Button>
      </div>
    </DrawerDialog>
  );
}
