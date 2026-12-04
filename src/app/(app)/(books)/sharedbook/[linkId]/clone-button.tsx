"use client";

import { Copy } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Loader } from "@/components/ui/loader";
import { revalidate } from "@/lib/actions/revalidate";

export function CloneButton({ linkId }: { linkId: string }) {
  const [loading, setLoading] = useState(false);

  const router = useRouter();

  const cloneBook = async () => {
    if (loading) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/links/${linkId}/clone`, {
        method: "POST",
      });

      if (res.status === 401) {
        router.push(
          `/auth/login?returnTo=${encodeURIComponent(`/sharedbook/${linkId}`)}`,
        );
        return;
      }

      const data = (await res.json().catch(() => null)) as {
        error?: string;
        bookId?: string;
      } | null;

      if (!res.ok || data?.error || !data?.bookId) {
        toast.error("Что-то пошло не так", {
          description: data?.error ?? "Не удалось скопировать книгу",
        });
        return;
      }

      toast.success("Книга скопирована", {
        description: "Теперь вы можете её читать",
        action: {
          label: "Перейти",
          onClick: () => router.push(`/books/${data.bookId}`),
        },
      });
      void revalidate("books");
    } catch {
      toast.error("Что-то пошло не так", {
        description: "Проверьте соединение и попробуйте ещё раз.",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Button
      variant="ghost"
      disabled={loading}
      onClick={cloneBook}
      className="flex items-center gap-2"
    >
      {loading ? <Loader className="size-4" /> : <Copy className="size-4" />}
      Копировать книгу
    </Button>
  );
}
