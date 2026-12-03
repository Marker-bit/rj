"use client";

import { BookCoverField, BookTextFields } from "@/components/book/book-fields";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader, Plus } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { groupBookSchema } from "@/lib/validation/schemas";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DrawerDialog } from "@/components/ui/drawer-dialog";
import { Form } from "@/components/ui/form";
import { revalidate } from "@/lib/actions/revalidate";

export function SuggestBook({ groupId }: { groupId: string }) {
  const [open, setOpen] = useState(false);
  const form = useForm<z.input<typeof groupBookSchema>>({
    resolver: zodResolver(groupBookSchema),
    defaultValues: { title: "", author: "", description: "", coverUrl: "" },
  });

  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);

  async function onSubmit(values: z.input<typeof groupBookSchema>) {
    setLoading(true);
    try {
      const response = await fetch(`/api/groups/${groupId}/suggest`, {
        method: "POST",
        body: JSON.stringify(values),
      });
      if (!response.ok) throw new Error("Suggestion failed");
      z.object({ id: z.string().min(1) }).parse(await response.json());
      form.reset();
      setOpen(false);
      void revalidate("groups");
    } catch {
      toast.error("Не удалось предложить книгу. Попробуйте ещё раз.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <Button
        aria-label="Предложить книгу"
        className="gap-1 max-sm:size-fit max-sm:p-2"
        onClick={() => setOpen(true)}
      >
        <Plus className="size-4" />
        <div className="max-sm:hidden">Предложить книгу</div>
      </Button>
      <DrawerDialog
        open={open}
        onOpenChange={(value) => {
          if (!loading) setOpen(value);
        }}
        className="min-w-[50vw]"
      >
        <DialogHeader>
          <DialogTitle>Предложить книгу</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-2">
            <BookCoverField
              uploading={uploading}
              onUploadingChange={setUploading}
              uploadClassName="ut-button:px-4"
            />
            <BookTextFields />
            <Button type="submit" disabled={loading || uploading}>
              {loading ? <Loader className="animate-spin" /> : <Plus />}
              Предложить
            </Button>
          </form>
        </Form>
      </DrawerDialog>
    </>
  );
}
