"use client";

import { cloneElement, type ReactElement, type ReactNode } from "react";
import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";

/**
 * A labelled form control bound to `name` in the surrounding form. The
 * child input receives the field props (value, onChange, …).
 */
export function LabeledField({
  name,
  label,
  description,
  className,
  children,
}: {
  name: string;
  label?: ReactNode;
  description?: ReactNode;
  className?: string;
  children: ReactElement;
}) {
  return (
    <FormField
      name={name}
      render={({ field }) => (
        <FormItem className={className}>
          {label !== undefined && <FormLabel>{label}</FormLabel>}
          <FormControl>{cloneElement(children, field)}</FormControl>
          {description !== undefined && (
            <FormDescription>{description}</FormDescription>
          )}
          <FormMessage />
        </FormItem>
      )}
    />
  );
}
