"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { SimpleTooltip } from "@/components/ui/simple-tooltip";

export function LeaveGroupButton({ groupId }: { groupId: string }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();

  const leaveGroup = async () => {
    try {
      const response = await fetch(`/api/groups/${groupId}/leave`, {
        method: "POST",
      });
      const result: unknown = await response.json();
      const failure = z.object({ error: z.string().min(1) }).safeParse(result);
      if (failure.success) throw new Error(failure.data.error);
      if (!response.ok) throw new Error("Попробуйте ещё раз.");
      const success = z.object({ message: z.string().min(1) }).parse(result);
      toast.success(success.message);
      setOpen(false);
      router.push("/");
      router.refresh();
    } catch (error) {
      toast.error("Возникла проблема при выходе", {
        description:
          error instanceof Error &&
          !(error instanceof z.ZodError) &&
          !(error instanceof SyntaxError) &&
          !(error instanceof TypeError)
            ? error.message
            : "Не удалось выйти из группы. Попробуйте ещё раз.",
      });
    }
  };

  return (
    <>
      <SimpleTooltip text="Выйти из группы">
        <Button
          aria-label="Выйти из группы"
          variant="outline"
          className="flex items-center gap-2"
          onClick={() => setOpen(true)}
        >
          <LogOut className="size-4" />
          <p className="max-sm:hidden">Выйти</p>
        </Button>
      </SimpleTooltip>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Выйти из группы?"
        description="Вы потеряете доступ к книгам и записям группы. Чтобы вернуться, попросите участника добавить вас или прислать ссылку."
        confirmLabel="Выйти из группы"
        onConfirm={leaveGroup}
      />
    </>
  );
}
