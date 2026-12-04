"use client";

import type { Recommendation } from "@/generated/prisma/browser";
import { BookHeartIcon, XIcon } from "lucide-react";
import { use, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useLocalStorage, useReadLocalStorage } from "usehooks-ts";
import { saveBookFromRec } from "@/lib/actions/books";
import { Button } from "../ui/button";
import { DialogDescription, DialogHeader, DialogTitle } from "../ui/dialog";
import { DrawerDialog } from "../ui/drawer-dialog";
import { revalidate } from "@/lib/actions/revalidate";

export default function RecommendationBar({
  recommendations,
}: {
  recommendations: Promise<Recommendation[] | null>;
}) {
  const recommendationsSync = use(recommendations);
  const [dismissed, setDismissed] = useLocalStorage<string[]>("dismissed", []);
  const disableRecs = useReadLocalStorage("disableRecs");
  const [isClient, setIsClient] = useState(false);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setIsClient(true);
  }, []);

  const showableRec = useMemo(
    () => recommendationsSync?.find((r) => !dismissed.includes(r.id)),
    [recommendationsSync, dismissed],
  );

  const saveBook = async () => {
    if (!showableRec?.id) return;
    setLoading(true);
    try {
      const res = await saveBookFromRec(showableRec.id);
      if (res?.error) {
        toast.error("Возникла проблема при добавлении книги", {
          description: res.error,
        });
      } else {
        toast.success("Книга успешно добавлена");
        void revalidate("recommendations");
      }
    } catch {
      toast.error("Возникла проблема при добавлении книги");
    } finally {
      setLoading(false);
    }
  };

  if (!recommendationsSync) return null;
  if (!showableRec) return null;
  if (disableRecs) return null;
  if (!isClient) return null;

  return (
    <div className="bg-muted text-foreground px-4 py-3">
      <div className="flex gap-2 md:items-center">
        <div className="flex grow gap-3 md:items-center">
          <div
            className="bg-primary/15 flex size-9 shrink-0 items-center justify-center rounded-full max-md:mt-0.5"
            aria-hidden="true"
          >
            <BookHeartIcon className="opacity-80" size={16} />
          </div>
          <div className="flex grow flex-col justify-between gap-3 md:flex-row md:items-center">
            <div className="space-y-0.5">
              <p className="text-sm font-medium">{showableRec.slogan}</p>
              <p className="text-muted-foreground text-sm">
                &quot;{showableRec.title}&quot; - {showableRec.author}
              </p>
            </div>
            <div className="flex gap-2 max-md:flex-wrap">
              <Button
                size="sm"
                className="text-sm"
                disabled={loading}
                onClick={saveBook}
              >
                Добавить себе
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="text-sm"
                onClick={() => setOpen(true)}
              >
                Больше информации
              </Button>
            </div>
          </div>
        </div>
        <Button
          variant="ghost"
          className="group -my-1.5 -me-2 size-8 shrink-0 p-0 hover:bg-transparent"
          aria-label="Закрыть рекомендацию"
          onClick={() => setDismissed([...dismissed, showableRec.id])}
        >
          <XIcon
            size={16}
            className="opacity-60 transition-opacity group-hover:opacity-100"
            aria-hidden="true"
          />
        </Button>
        <DrawerDialog open={open} onOpenChange={setOpen}>
          <DialogHeader>
            <DialogTitle>
              {showableRec.title} - {showableRec.author}
            </DialogTitle>
            <DialogDescription>{showableRec.bookInfo}</DialogDescription>
          </DialogHeader>
        </DrawerDialog>
      </div>
    </div>
  );
}
