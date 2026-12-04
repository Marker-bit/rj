import {
  BookCoverField,
  BookExtraFields,
  BookTextFields,
} from "@/components/book/book-fields";
import { zodResolver } from "@hookform/resolvers/zod";
import type { Book } from "@/generated/prisma/client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Edit, InfoIcon, Loader } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { DrawerDialog } from "@/components/ui/drawer-dialog";
import { Button } from "../../ui/button";
import { DialogHeader, DialogTitle } from "../../ui/dialog";
import { Form } from "../../ui/form";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";
import { Calligraph } from "calligraph";
import { AnimatePresence, motion } from "motion/react";
import { revalidate } from "@/lib/actions/revalidate";
import {
  type bookSchema,
  createBookEditSchema,
  omitUnchangedCoverUrl,
} from "@/lib/validation/schemas";
import { parseBookFields } from "@/lib/book-fields";

export function EditBookModal({
  open,
  setOpen,
  book,
  onUpdate,
}: {
  open: boolean;
  setOpen: (b: boolean) => void;
  book: Book;
  onUpdate?: (book: z.infer<typeof bookSchema>) => void;
}) {
  const queryClient = useQueryClient();
  const [clamp, setClamp] = useState(true);
  const [fileUploading, setFileUploading] = useState(false);
  const [coverBaseline, setCoverBaseline] = useState(book.coverUrl ?? "");
  const formSchema = useMemo(
    () => createBookEditSchema(coverBaseline),
    [coverBaseline],
  );

  const fieldsData = parseBookFields(book.fields);
  const form = useForm<z.infer<typeof bookSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      title: book.title,
      author: book.author,
      pages: book.pages,
      description: book.description ?? "",
      coverUrl: book.coverUrl ?? "",
      fields: fieldsData ?? [],
    },
  });

  useEffect(() => {
    if (!open) return;
    setClamp(true);
    setCoverBaseline(book.coverUrl ?? "");
    form.reset({
      title: book.title,
      author: book.author,
      pages: book.pages,
      description: book.description ?? "",
      coverUrl: book.coverUrl ?? "",
      fields: parseBookFields(book.fields),
    });
  }, [open, book, form]);

  const pages = form.watch("pages");

  const editMutation = useMutation({
    mutationFn: async (values: z.input<typeof bookSchema>) => {
      const payload = omitUnchangedCoverUrl(values, coverBaseline);
      const response = await fetch(`/api/books/${book.id}/`, {
        method: "PATCH",
        body: JSON.stringify({ ...payload, clamp }),
      });
      if (!response.ok) throw new Error("Book update failed");
    },
    onError: () => {
      toast.error("Не удалось сохранить книгу", {
        description:
          "Проверьте соединение и попробуйте ещё раз. Введённые данные сохранены в форме.",
      });
    },
    meta: { errorHandled: true },
    onSuccess: (_, values) => {
      setCoverBaseline(values.coverUrl ?? "");
      queryClient.invalidateQueries({
        queryKey: ["books"],
      });
      queryClient.invalidateQueries({
        queryKey: ["events"],
      });
      void revalidate("books");
      onUpdate?.(values);
      setOpen(false);
    },
  });

  async function onSubmit(values: z.infer<typeof bookSchema>) {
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
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="space-y-2 overflow-y-auto"
        >
          <BookCoverField
            uploading={fileUploading}
            onUploadingChange={setFileUploading}
            removeClassName="dark:bg-background dark:hover:bg-accent"
          />
          <BookTextFields
            pagesExtra={
              <AnimatePresence>
                {pages != book.pages && (
                  <motion.div
                    initial={{
                      opacity: 0,
                      height: 0,
                      filter: "blur(8px)",
                    }}
                    animate={{
                      opacity: 1,
                      height: "auto",
                      filter: "blur(0px)",
                    }}
                    exit={{
                      opacity: 0,
                      height: 0,
                      filter: "blur(8px)",
                    }}
                    className="origin-top"
                  >
                    <Alert className="border-blue-200 bg-blue-50 text-blue-900 dark:border-blue-900 dark:bg-blue-950 dark:text-blue-50">
                      <InfoIcon />
                      <AlertTitle>Вы изменили количество страниц</AlertTitle>
                      <AlertDescription className="text-black/60 dark:text-white/60 whitespace-normal">
                        <AnimatePresence mode="wait">
                          {clamp ? (
                            <motion.p
                              key="clamp-on"
                              initial={{ opacity: 0 }}
                              animate={{ opacity: 1 }}
                              exit={{ opacity: 0 }}
                              transition={{ duration: 0.2 }}
                            >
                              Чтобы избежать ошибок, данные о прочитанных
                              страницах будут пересчитаны под новое количество
                              страниц в книге.
                            </motion.p>
                          ) : (
                            <motion.p
                              key="clamp-off"
                              initial={{ opacity: 0 }}
                              animate={{ opacity: 1 }}
                              exit={{ opacity: 0 }}
                              transition={{ duration: 0.2 }}
                            >
                              Данные о прочитанных страницах <b>не</b> будут
                              пересчитаны под новое количество страниц в книге,
                              так как вы отключили автоматический пересчет.
                            </motion.p>
                          )}
                        </AnimatePresence>
                      </AlertDescription>
                      <AlertAction>
                        <Button
                          size="xs"
                          variant="ghost"
                          className="hover:bg-black/10 dark:hover:bg-white/10"
                          type="button"
                          onClick={() => setClamp((c) => !c)}
                        >
                          <Calligraph>
                            {clamp ? "Не менять события" : "Менять события"}
                          </Calligraph>
                        </Button>
                      </AlertAction>
                    </Alert>
                  </motion.div>
                )}
              </AnimatePresence>
            }
          />
          <BookExtraFields />
          <Button
            type="submit"
            disabled={editMutation.isPending || fileUploading}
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
