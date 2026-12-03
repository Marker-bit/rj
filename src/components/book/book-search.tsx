"use client";

import { BookMinus, SearchIcon } from "lucide-react";
import { useId } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function BookSearchInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();

  return (
    <form
      className="relative w-full"
      onSubmit={(event) => {
        event.preventDefault();
        document.getElementById(id)?.blur();
      }}
    >
      <Label htmlFor={id} className="sr-only">
        Поиск по книгам
      </Label>
      <Input
        id={id}
        className="peer ps-9 pe-9"
        placeholder="Поиск по названию или автору..."
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <div className="text-muted-foreground pointer-events-none absolute inset-y-0 start-0 flex items-center justify-center ps-3 peer-disabled:opacity-50">
        <SearchIcon size={16} />
      </div>
    </form>
  );
}

export function BookSearchStatus({
  shown,
  total,
  onReset,
  children,
}: {
  shown: number;
  total: number;
  onReset: () => void;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Badge variant="outline" role="status" aria-live="polite">
        Показано {shown} из {total}
      </Badge>
      {children}
      <Button variant="outline" onClick={onReset} className="md:w-fit">
        Сбросить фильтры
      </Button>
    </div>
  );
}

export function BooksNotFound({ children }: { children?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border p-4">
      <BookMinus className="size-8 text-muted-foreground" />
      <div className="flex flex-col">
        <div className="font-medium">Ничего не найдено</div>
        <div className="text-sm text-muted-foreground">
          Попробуйте изменить поиск или сбросить фильтры.
          {children}
        </div>
      </div>
    </div>
  );
}
