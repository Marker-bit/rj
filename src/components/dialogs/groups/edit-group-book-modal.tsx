import { zodResolver } from "@hookform/resolvers/zod";
import type { Group, GroupBook } from "@/generated/prisma/client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Edit, Loader } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { BookCoverField, BookTextFields } from "@/components/book/book-fields";
import type { z } from "zod";
import {
  createGroupBookEditSchema,
  type groupBookSchema,
  omitUnchangedCoverUrl,
} from "@/lib/validation/schemas";
import { DrawerDialog } from "@/components/ui/drawer-dialog";
import { Button } from "../../ui/button";
import { DialogHeader, DialogTitle } from "../../ui/dialog";
import { Form } from "../../ui/form";
import { revalidate } from "@/lib/actions/revalidate";

export function EditGroupBookModal({
  open,
  setOpen,
  book,
}: {
  open: boolean;
  setOpen: (b: boolean) => void;
  book: GroupBook & {
    group: Group;
  };
}) {
  const queryClient = useQueryClient();
  const [uploading, setUploading] = useState(false);
  const [coverBaseline, setCoverBaseline] = useState(book.coverUrl ?? "");
  const formSchema = useMemo(
    () => createGroupBookEditSchema(coverBaseline),
    [coverBaseline],
  );
  const form = useForm<z.input<typeof groupBookSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      title: book.title,
      author: book.author,
      pages: book.pages,
      description: book.description ?? "",
      coverUrl: book.coverUrl ?? "",
    },
  });

  useEffect(() => {
    if (!open) return;
    setCoverBaseline(book.coverUrl ?? "");
    form.reset({
      title: book.title,
      author: book.author,
      pages: book.pages,
      description: book.description ?? "",
      coverUrl: book.coverUrl ?? "",
    });
  }, [open, book, form]);

  const editMutation = useMutation({
    mutationFn: async (values: z.input<typeof groupBookSchema>) => {
      const response = await fetch(
        `/api/groups/${book.group.id}/books/${book.id}/`,
        {
          method: "PATCH",
          body: JSON.stringify(omitUnchangedCoverUrl(values, coverBaseline)),
        },
      );
      if (!response.ok) {
        const res = await response.json().catch(() => null);
        throw new Error(
          typeof res?.error === "string"
            ? res.error
            : "Не удалось сохранить книгу",
        );
      }
    },
    onError: (error) => {
      toast.error("Не удалось сохранить книгу", {
        description: error.message,
      });
    },
    meta: { errorHandled: true },
    onSuccess: (_data, variables) => {
      setCoverBaseline(variables.coverUrl ?? "");
      queryClient.invalidateQueries({
        queryKey: ["books"],
      });
      queryClient.invalidateQueries({
        queryKey: ["events"],
      });
      void revalidate("groups");
      setOpen(false);
    },
  });

  function onSubmit(values: z.input<typeof groupBookSchema>) {
    editMutation.mutate(values);
  }

  return (
    <DrawerDialog open={open} onOpenChange={setOpen} className="min-w-[50vw]">
      <DialogHeader className="mb-2">
        <DialogTitle className="flex items-center gap-2">
          <Edit className="size-4" /> Редактировать книгу
        </DialogTitle>
      </DialogHeader>
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-2">
          <BookCoverField
            uploading={uploading}
            onUploadingChange={setUploading}
          />
          <BookTextFields />
          <Button
            type="submit"
            disabled={editMutation.isPending || uploading}
            className="gap-2"
          >
            {editMutation.isPending ? (
              <Loader className="size-4 animate-spin" />
            ) : (
              <Edit className="size-4" />
            )}
            Редактировать
          </Button>
        </form>
      </Form>
    </DrawerDialog>
  );
}
