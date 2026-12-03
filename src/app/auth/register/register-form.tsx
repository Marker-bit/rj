"use client";

import { AuthConsent, useAuthSubmit } from "../use-auth-submit";
import { LabeledField } from "@/components/labeled-field";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Loader } from "@/components/ui/loader";
import { useUsernameAvailability } from "@/hooks/use-username-availability";
import { authPageHref } from "@/lib/auth-return-path";
import { registerSchema } from "@/lib/validation/schemas";

export function RegisterForm({ returnTo }: { returnTo: string }) {
  const { found: usernameFound, check: fetchUsername } =
    useUsernameAvailability();
  const form = useForm<z.infer<typeof registerSchema>>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      username: "",
      password: "",
      firstName: "",
      lastName: "",
    },
  });
  const userMutation = useAuthSubmit({
    endpoint: "/api/auth/register",
    returnTo,
    errorTitle: "Возникла проблема при регистрации",
  });

  function onSubmit(values: z.infer<typeof registerSchema>) {
    userMutation.mutate(values);
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-2">
        <div className="flex w-full gap-2">
          <LabeledField
            name="firstName"
            label="Имя (псевдоним)"
            className="w-full"
          >
            <Input />
          </LabeledField>
          <LabeledField name="lastName" label="Фамилия" className="w-full">
            <Input />
          </LabeledField>
        </div>
        <FormField
          control={form.control}
          name="username"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Имя пользователя</FormLabel>
              <div className="flex flex-col gap-1">
                <FormControl>
                  <Input
                    placeholder="ivan.ivanov"
                    {...field}
                    onChange={(e) => {
                      field.onChange(e);
                      fetchUsername(e.target.value);
                    }}
                  />
                </FormControl>

                {usernameFound === true && (
                  <div className="text-xs">
                    Пользователь с таким именем уже существует, выберите другое
                  </div>
                )}
              </div>
              <FormDescription>
                От 3 до 15 символов: латинские буквы, цифры, _, . и -.
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <LabeledField
          name="password"
          label="Пароль"
          description="Не менее 8 символов."
        >
          <Input type="password" />
        </LabeledField>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={userMutation.isPending}>
            {userMutation.isPending && <Loader invert className="size-4" />}
            Зарегистрироваться
          </Button>
          <Button variant="ghost" asChild>
            <Link href={authPageHref("login", returnTo)}>
              Есть аккаунт? Войти
            </Link>
          </Button>
        </div>
        <AuthConsent action="регистрации" />
      </form>
    </Form>
  );
}
