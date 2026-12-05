"use client";

import { Plus, Trash, X } from "lucide-react";
import Image from "next/image";
import type { ReactNode } from "react";
import { useFieldArray, useFormContext } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { SimpleTooltip } from "@/components/ui/simple-tooltip";
import { Textarea } from "@/components/ui/textarea";
import { UploadButton } from "@/components/uploadthing";
import { isRenderableImageSrc } from "@/lib/image-url";

/** Cover image picker bound to the surrounding form's `coverUrl` field. */
export function BookCoverField({
  uploading = false,
  onUploadingChange,
  removeClassName,
  uploadClassName = "ut-button:bg-blue-500 ut-button:ut-readying:bg-blue-500/50 ut-button:px-4 ut-button:ut-uploading:bg-blue-500/50",
}: {
  uploading?: boolean;
  onUploadingChange?: (uploading: boolean) => void;
  removeClassName?: string;
  uploadClassName?: string;
}) {
  return (
    <FormField
      name="coverUrl"
      render={({ field }) => (
        <FormItem>
          {field.value ? (
            <div className="relative w-fit">
              {isRenderableImageSrc(field.value) ? (
                <Image
                  src={field.value}
                  width={500}
                  height={500}
                  className="h-52 w-auto rounded-md"
                  alt="Обложка книги"
                />
              ) : (
                <div className="flex h-52 w-36 items-center justify-center rounded-md border bg-muted p-3 text-center text-xs text-muted-foreground">
                  Предпросмотр недоступен
                </div>
              )}
              <div className="absolute right-0 top-2 flex translate-x-1/2 flex-col gap-2">
                <SimpleTooltip text="Удалить обложку">
                  <Button
                    size="icon"
                    variant="outline"
                    aria-label="Удалить обложку"
                    onClick={() => field.onChange("")}
                    type="button"
                    className={removeClassName ?? "size-fit p-1"}
                  >
                    <Trash className="size-4" />
                  </Button>
                </SimpleTooltip>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <UploadButton
                endpoint="bookCover"
                content={{
                  button: ({ ready, isUploading }) =>
                    isUploading || uploading
                      ? "Загрузка..."
                      : ready
                        ? "Обложка"
                        : "Подождите...",
                  allowedContent: "Картинка (до 8МБ)",
                }}
                onClientUploadComplete={(res) => {
                  field.onChange(res[0].ufsUrl);
                  onUploadingChange?.(false);
                }}
                onUploadError={(error: Error) => {
                  onUploadingChange?.(false);
                  toast.error("Ошибка при загрузке обложки", {
                    description: `${error.message}. Попробуйте загрузить обложку ещё раз.`,
                  });
                }}
                onUploadBegin={() => onUploadingChange?.(true)}
                className={uploadClassName}
              />
            </div>
          )}
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

function TextField({
  name,
  label,
  children,
}: {
  name: string;
  label: string;
  children?: ReactNode;
}) {
  return (
    <FormField
      name={name}
      render={({ field }) => (
        <FormItem>
          <FormLabel>{label}</FormLabel>
          <FormControl>
            {name === "description" ? (
              <Textarea {...field} />
            ) : name === "pages" ? (
              <Input {...field} value={field.value ?? ""} type="number" />
            ) : (
              <Input {...field} />
            )}
          </FormControl>
          <FormMessage />
          {children}
        </FormItem>
      )}
    />
  );
}

/** Title, author, page count and description inputs. */
export function BookTextFields({ pagesExtra }: { pagesExtra?: ReactNode }) {
  return (
    <>
      <TextField name="title" label="Название" />
      <TextField name="author" label="Автор" />
      <TextField name="pages" label="Кол-во страниц">
        {pagesExtra}
      </TextField>
      <TextField name="description" label="Описание" />
    </>
  );
}

/** Editable list of custom `fields` (title/value pairs). */
export function BookExtraFields() {
  const { control } = useFormContext<{
    fields: { title: string; value: string }[];
  }>();
  const { fields, append, remove } = useFieldArray({ name: "fields", control });

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-1">
        <FormLabel className="mt-2">Поля</FormLabel>
        <FormDescription>
          Добавьте дополнительные поля с информацией о книге.
        </FormDescription>
      </div>
      {fields.map((formField, index) => (
        <FormItem key={formField.id}>
          <FormControl>
            <div className="flex flex-col items-center gap-2 sm:flex-row">
              {(["title", "value"] as const).map((key) => (
                <FormField
                  key={key}
                  control={control}
                  name={`fields.${index}.${key}`}
                  render={({ field }) => (
                    <FormItem className="w-full">
                      <Input
                        {...field}
                        placeholder={
                          key === "title" ? "Название поля" : "Значение поля"
                        }
                      />
                      <FormMessage />
                    </FormItem>
                  )}
                />
              ))}
              <SimpleTooltip text="Удалить поле">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Удалить поле"
                  onClick={() => remove(index)}
                >
                  <X className="size-4" />
                </Button>
              </SimpleTooltip>
            </div>
          </FormControl>
        </FormItem>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="mt-2 place-self-start"
        onClick={() => append({ title: "", value: "" })}
      >
        <Plus />
        Добавить поле
      </Button>
    </div>
  );
}
