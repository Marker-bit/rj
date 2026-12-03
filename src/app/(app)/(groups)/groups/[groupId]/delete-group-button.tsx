"use client";

import { Trash } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { SimpleTooltip } from "@/components/ui/simple-tooltip";

export function DeleteGroupButton({ groupId }: { groupId: string }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();

  const deleteGroup = async () => {
    try {
      const response = await fetch(`/api/groups/${groupId}`, {
        method: "DELETE",
      });
      if (!response.ok) throw new Error("Group deletion failed");
      const result = z
        .object({ message: z.string().min(1) })
        .parse(await response.json());
      toast.success(result.message);
      setOpen(false);
      router.push("/");
      router.refresh();
    } catch {
      toast.error("Возникла проблема при удалении группы", {
        description: "Попробуйте ещё раз.",
      });
    }
  };

  return (
    <>
      <SimpleTooltip text="Удалить группу">
        <Button
          aria-label="Удалить группу"
          variant="outline"
          className="flex items-center gap-2"
          onClick={() => setOpen(true)}
        >
          <Trash className="size-4" />
          <p className="max-sm:hidden">Удалить</p>
        </Button>
      </SimpleTooltip>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Удалить группу"
        description="Вы уверены, что хотите удалить группу? Это действие необратимо."
        icon={<Trash className="size-4" />}
        onConfirm={deleteGroup}
      />
    </>
  );
}
