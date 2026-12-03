"use client";

import { ArrowLeft, ArrowRight } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";

export default function Pagination({
  currentPage,
  totalPages,
}: {
  currentPage: number;
  totalPages: number;
}) {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const { push } = useRouter();

  const changePage = (page: number) => {
    const params = new URLSearchParams(searchParams);
    params.set("page", page.toString());

    push(`${pathname}?${params.toString()}`);
  };

  return (
    <div className="flex items-center justify-between">
      <Button
        onClick={() => changePage(currentPage - 1)}
        className="flex items-center gap-2"
        disabled={currentPage === 1}
      >
        <ArrowLeft className="size-4" />
        <div className="max-sm:hidden">Назад</div>
      </Button>
      {currentPage}/{totalPages}
      <Button
        onClick={() => changePage(currentPage + 1)}
        className="flex items-center gap-2"
        disabled={currentPage === totalPages}
      >
        <div className="max-sm:hidden">Вперёд</div>
        <ArrowRight className="size-4" />
      </Button>
    </div>
  );
}
