"use client";

import { AuthConsent, useAuthSubmit } from "../use-auth-submit";
import { LabeledField } from "@/components/labeled-field";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Loader } from "@/components/ui/loader";
import { authPageHref } from "@/lib/auth-return-path";
const formSchema = z.object({
  username: z.string(),
  password: z.string(),
});

export function LoginForm({ returnTo }: { returnTo: string }) {
  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      username: "",
      password: "",
    },
  });
  const userMutation = useAuthSubmit({
    endpoint: "/api/auth/login",
    returnTo,
    errorTitle: "Возникла проблема при входе",
    successMessage: "Вы успешно авторизовались",
  });

  function onSubmit(values: z.infer<typeof formSchema>) {
    userMutation.mutate(values);
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-2">
        <LabeledField name="username" label="Имя пользователя">
          <Input placeholder="ivan.ivanov" />
        </LabeledField>
        <LabeledField name="password" label="Пароль">
          <Input type="password" />
        </LabeledField>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={userMutation.isPending}>
            {userMutation.isPending && <Loader invert className="size-4" />}
            Авторизоваться
          </Button>
          <Button variant="ghost" asChild>
            <Link href={authPageHref("register", returnTo)}>
              Нет аккаунта? Зарегистрироваться
            </Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/auth/reset-password">Забыл пароль</Link>
          </Button>
        </div>
        <AuthConsent action="авторизации" />
      </form>
    </Form>
  );
}
