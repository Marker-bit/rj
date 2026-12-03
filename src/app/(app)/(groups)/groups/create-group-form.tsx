"use client";

import { LabeledField } from "@/components/labeled-field";
import { zodResolver } from "@hookform/resolvers/zod";
import { PlusIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";

const formSchema = z.object({
  title: z.string().min(1),
});

export function CreateGroupForm() {
  const [loading, setLoading] = useState(false);
  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      title: "",
    },
  });
  const router = useRouter();

  async function onSubmit(values: z.infer<typeof formSchema>) {
    setLoading(true);
    try {
      const response = await fetch("/api/groups", {
        method: "POST",
        body: JSON.stringify(values),
      });
      if (!response.ok) throw new Error("Group creation failed");
      const group = z
        .object({ id: z.string().min(1) })
        .parse(await response.json());
      router.push(`/groups/${group.id}`);
    } catch {
      toast.error("Не удалось создать группу");
    } finally {
      setLoading(false);
    }
  }
  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
        <LabeledField name="title" label="Название">
          <Input />
        </LabeledField>
        <Button type="submit" className="gap-2" disabled={loading}>
          {loading ? <Spinner /> : <PlusIcon />}
          Добавить
        </Button>
      </form>
    </Form>
  );
}
