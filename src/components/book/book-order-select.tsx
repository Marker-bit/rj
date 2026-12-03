"use client";

import {
  ArrowDownAZ,
  Calendar,
  History,
  Percent,
  type LucideIcon,
} from "lucide-react";
import { useId } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { BookListOrder, BookOrder } from "@/lib/book-order";

const orderOptions: Record<BookListOrder, { icon: LucideIcon; label: string }> =
  {
    percent: { icon: Percent, label: "По прогрессу в книге" },
    activity: { icon: Calendar, label: "По последней активности" },
    oldest: { icon: History, label: "Сначала давние" },
    title: { icon: ArrowDownAZ, label: "По названию" },
  };

const libraryOrders: readonly BookOrder[] = ["percent", "activity"];

export function BookOrderSelect<T extends BookListOrder = BookOrder>({
  sort,
  onChange,
  options = libraryOrders as readonly T[],
}: {
  sort: T;
  onChange: (value: T) => void;
  options?: readonly T[];
}) {
  const id = useId();

  return (
    <div className="group relative w-full">
      <label
        htmlFor={id}
        className="bg-background text-foreground absolute start-1 top-0 z-10 block -translate-y-1/2 px-2 text-xs font-medium group-has-disabled:opacity-50"
      >
        Сортировка
      </label>
      <Select
        value={sort}
        onValueChange={(value) => {
          const next = options.find((option) => option === value);
          if (next) onChange(next);
        }}
      >
        <SelectTrigger
          id={id}
          className="[&>span_svg]:text-muted-foreground [&>span]:flex [&>span]:items-center [&>span]:gap-2 [&>span_svg]:shrink-0 w-full"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent className="[&_*[role=option]>span>svg]:text-muted-foreground [&_*[role=option]>span]:flex [&_*[role=option]>span]:gap-2 [&_*[role=option]>span>svg]:shrink-0">
          {options.map((option) => {
            const { icon: Icon, label } = orderOptions[option];
            return (
              <SelectItem key={option} value={option}>
                <Icon size={16} aria-hidden="true" />
                <span className="truncate">{label}</span>
              </SelectItem>
            );
          })}
        </SelectContent>
      </Select>
    </div>
  );
}
