import { z } from "zod";

import { USERNAME_MESSAGE, USERNAME_REGEX } from "@/lib/api-validate";
import { isAllowedImageUrl, optionalImageUrlSchema } from "@/lib/image-url";

export const registerSchema = z.object({
  username: z
    .string()
    .regex(
      /^[a-zA-Z0-9_.-]{3,15}$/,
      "Имя пользователя должно быть буквенно-цифровой строкой, которая может включать в себя _, . и -, длиной от 3 до 15 символов.",
    ),
  password: z
    .string()
    .min(8, "Пароль должен содержать минимум 8 символов")
    .max(256, "Пароль слишком длинный"),
  firstName: z
    .string({
      error: "Имя обязательно",
    })
    .min(3, "Имя должно содержать минимум 3 символа"),
  lastName: z
    .string()
    .min(3, "Фамилия должна содержать минимум 3 символа")
    .or(z.literal("")),
});

export const settingsSchema = z.object({
  username: z.string().regex(USERNAME_REGEX, USERNAME_MESSAGE),
  firstName: z.string().trim().min(1, "Требуется имя").max(50),
  lastName: z.string().trim().max(50, "Максимум 50 символов").optional(),
  avatarUrl: optionalImageUrlSchema,
  shareSubscriptions: z
    .enum(["ALL", "SUBS", "NONE"])
    .default("NONE")
    .optional(),
  shareFollowers: z.enum(["ALL", "SUBS", "NONE"]).default("NONE").optional(),
  shareStats: z.enum(["ALL", "SUBS", "NONE"]).default("NONE").optional(),
  hideActivity: z.boolean(),
});

export const settingsPatchSchema = z.object({
  username: z.string().regex(USERNAME_REGEX, USERNAME_MESSAGE),
  firstName: z.string().trim().min(1, "Требуется имя").max(50),
  lastName: z.string().trim().max(50, "Максимум 50 символов").optional(),
  avatarUrl: optionalImageUrlSchema,
  shareSubscriptions: z.enum(["ALL", "SUBS", "NONE"]).optional(),
  shareFollowers: z.enum(["ALL", "SUBS", "NONE"]).optional(),
  shareStats: z.enum(["ALL", "SUBS", "NONE"]).optional(),
  hideActivity: z.boolean().optional(),
});

const positivePageNumber = z.int32().positive();

export const submittedPageNumber = z
  .union([z.number(), z.string()])
  .transform(Number)
  .pipe(positivePageNumber);

/** Book fields shared by group books and group suggestions (client forms). */
export const groupBookSchema = z.object({
  title: z.string().min(1),
  author: z.string().min(1),
  pages: z.coerce.number<number>().pipe(positivePageNumber),
  description: z.string().optional(),
  coverUrl: optionalImageUrlSchema,
});

export const bookSchema = z.object({
  title: z.string().min(1),
  author: z.string().min(1),
  pages: z.coerce.number<number>().pipe(positivePageNumber),
  description: z.string().optional(),
  coverUrl: optionalImageUrlSchema,
  fields: z.array(
    z.object({
      title: z.string({ error: "Название поля обязательно" }),
      value: z.string({
        error: "Значение поля обязательно",
      }),
    }),
  ),
});

const resetBookSchema = z
  .object({
    title: z.string().trim().min(1, "Укажите точное название книги"),
    author: z.string().trim().optional(),
    pages: z
      .union([z.literal(""), z.coerce.number<number>().int().min(1)])
      .transform((value) => (value === "" ? undefined : value))
      .optional(),
  })
  .superRefine((book, ctx) => {
    if (!book.author && book.pages === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["author"],
        message: "Укажите автора или количество страниц",
      });
    }
  });

export const resetPasswordSchema = z
  .object({
    username: z.string().trim().min(1, "Введите имя пользователя"),
    password: z
      .string()
      .min(8, "Пароль должен содержать минимум 8 символов")
      .max(256, "Пароль слишком длинный"),
    confirmPassword: z.string().min(1, "Повторите пароль"),
    book1: resetBookSchema,
    book2: resetBookSchema,
    book3: resetBookSchema,
  })
  .refine((values) => values.password === values.confirmPassword, {
    path: ["confirmPassword"],
    message: "Пароли не совпадают",
  });

function optionalEditImageUrlSchema(currentUrl: string) {
  return z
    .string()
    .optional()
    .refine((val) => !val || val === currentUrl || isAllowedImageUrl(val), {
      message: "Недопустимый URL изображения",
    });
}

/**
 * Client settings form schema that allows a user's unchanged legacy avatar URL
 * (which is omitted from the PATCH body) while still enforcing the image host
 * allowlist on any replacement URL.
 */
export function createSettingsFormSchema(currentAvatarUrl: string) {
  return settingsSchema.extend({
    avatarUrl: optionalEditImageUrlSchema(currentAvatarUrl),
  });
}

export function buildSettingsPatchPayload(
  values: z.infer<typeof settingsSchema>,
  currentAvatarUrl: string,
): Omit<z.infer<typeof settingsSchema>, "avatarUrl"> & {
  avatarUrl?: string;
} {
  if ((values.avatarUrl ?? "") === currentAvatarUrl) {
    const { avatarUrl: _unchangedAvatar, ...rest } = values;
    return rest;
  }
  return values;
}

/**
 * Edit form schemas for personal and group books that allow an unchanged
 * legacy coverUrl (omitted from PATCH payloads) while validating replacements
 * against the image host allowlist.
 */
export function createBookEditSchema(currentCoverUrl: string) {
  return bookSchema.extend({
    coverUrl: optionalEditImageUrlSchema(currentCoverUrl),
  });
}

export function createGroupBookEditSchema(currentCoverUrl: string) {
  return groupBookSchema.extend({
    coverUrl: optionalEditImageUrlSchema(currentCoverUrl),
  });
}

export function omitUnchangedCoverUrl<T extends { coverUrl?: string }>(
  values: T,
  currentCoverUrl: string,
): Omit<T, "coverUrl"> & { coverUrl?: string } {
  if ((values.coverUrl ?? "") === currentCoverUrl) {
    const { coverUrl: _unchangedCover, ...rest } = values;
    return rest;
  }
  return values;
}
