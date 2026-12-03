"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader, Plus } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { BookCoverField, BookTextFields } from "@/components/book/book-fields";
import type { z } from "zod";
import { groupBookSchema } from "@/lib/validation/schemas";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import { DialogHeader, DialogTitle } from "../ui/dialog";
import { DrawerDialog } from "../ui/drawer-dialog";
import { revalidate } from "@/lib/actions/revalidate";

export function GroupBookForm({
  onSuccess,
  groupId,
  open,
  setOpen,
}: {
  onSuccess?: () => void;
  groupId: string;
  open: boolean;
  setOpen: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [uploading, setUploading] = useState(false);
  const form = useForm<z.input<typeof groupBookSchema>>({
    resolver: zodResolver(groupBookSchema),
  });

  const bookMutation = useMutation({
    mutationFn: (values: z.input<typeof groupBookSchema>) =>
      fetch(`/api/groups/${groupId}/books`, {
        method: "POST",
        body: JSON.stringify(values),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["books"],
      });
      form.reset({
        title: "",
        author: "",
        pages: NaN,
        coverUrl: "",
        description: "",
      });
      if (onSuccess) onSuccess();
      setOpen(false);
      void revalidate("books");
    },
  });

  function onSubmit(values: z.input<typeof groupBookSchema>) {
    bookMutation.mutate(values);
  }

  return (
    <DrawerDialog open={open} onOpenChange={setOpen} className="min-w-[50vw]">
      <DialogHeader>
        <DialogTitle>Добавить книгу</DialogTitle>
      </DialogHeader>
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-2">
          <BookCoverField
            uploading={uploading}
            onUploadingChange={setUploading}
          />
          <BookTextFields />
          <Button type="submit" disabled={bookMutation.isPending || uploading}>
            {bookMutation.isPending ? (
              <Loader className="animate-spin" />
            ) : (
              <Plus />
            )}
            Создать
          </Button>
        </form>
      </Form>
    </DrawerDialog>
  );
}
