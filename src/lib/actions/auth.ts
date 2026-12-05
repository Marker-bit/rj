"use server";

import { hash } from "@node-rs/argon2";
import { cookies, headers } from "next/headers";
import { z } from "zod";
import { lucia } from "../auth";
import { db } from "../db";
import {
  checkClientRateLimit,
  checkRateLimit,
  getClientIp,
} from "../rate-limit";
import { validateRequest } from "../server-validate-request";

const resetBookPayloadSchema = z
  .object({
    title: z.string().trim().min(1),
    author: z.string().trim().optional(),
    pages: z
      .union([z.literal(""), z.null(), z.coerce.number().int().min(1)])
      .transform((value) =>
        value === "" || value === null ? undefined : value,
      )
      .optional(),
  })
  .refine((book) => Boolean(book.author) || book.pages !== undefined);

const resetPasswordPayloadSchema = z.object({
  username: z.string().trim().min(1),
  password: z.string().min(8).max(256),
  book1: resetBookPayloadSchema,
  book2: resetBookPayloadSchema,
  book3: resetBookPayloadSchema,
});

export async function resetPassword(data: {
  username: string;
  password: string;
  book1: {
    title: string;
    author?: string | undefined;
    pages?: number | undefined;
  };
  book2: {
    title: string;
    author?: string | undefined;
    pages?: number | undefined;
  };
  book3: {
    title: string;
    author?: string | undefined;
    pages?: number | undefined;
  };
}) {
  const parsed = resetPasswordPayloadSchema.safeParse(data);
  if (!parsed.success) {
    return {
      error: true,
      message: "Некорректные данные формы",
    };
  }

  const normalizedUsername = parsed.data.username.replace(/^@+/, "").trim();
  if (!normalizedUsername) {
    return {
      error: true,
      message: "Не удалось подтвердить данные аккаунта",
    };
  }

  const ip = getClientIp(await headers());
  const ipRateLimit = checkClientRateLimit("reset", ip, {
    perIp: { limit: 10, windowMs: 60 * 60 * 1000 },
    unidentified: { limit: 100, windowMs: 60 * 60 * 1000 },
  });
  if (!ipRateLimit.ok) {
    const minutes = Math.max(1, Math.ceil(ipRateLimit.retryAfterMs / 60_000));
    return {
      error: true,
      message: `Слишком много попыток. Попробуйте снова через ${minutes} мин.`,
    };
  }
  const rateLimit = checkRateLimit(`reset:account:${normalizedUsername}`, {
    limit: 5,
    windowMs: 60 * 60 * 1000,
  });
  if (!rateLimit.ok) {
    const minutes = Math.max(1, Math.ceil(rateLimit.retryAfterMs / 60_000));
    return {
      error: true,
      message: `Слишком много попыток. Попробуйте снова через ${minutes} мин.`,
    };
  }

  function normalize(value: string) {
    return value.trim().replace(/\s+/g, " ").toLocaleLowerCase("ru");
  }

  if (
    normalize(parsed.data.book1.title) === normalize(parsed.data.book2.title) ||
    normalize(parsed.data.book1.title) === normalize(parsed.data.book3.title) ||
    normalize(parsed.data.book2.title) === normalize(parsed.data.book3.title)
  ) {
    return {
      error: true,
      message: "Книги не могут быть одинаковыми",
    };
  }

  const user = await db.user.findUnique({
    where: {
      username: normalizedUsername,
    },
    include: {
      books: true,
    },
  });
  if (!user) {
    return {
      error: true,
      message: "Не удалось подтвердить данные аккаунта",
    };
  }

  const goodBooks = user.books.filter((book) => book.groupBookId === null); // книги не в группе

  if (goodBooks.length < 3) {
    return {
      error: true,
      message: "Не удалось подтвердить данные аккаунта",
    };
  }

  function validateBook(
    book: { title: string; author: string; pages: number },
    goodBook: {
      title: string;
      author?: string | undefined;
      pages?: number | undefined;
    },
  ) {
    return (
      normalize(book.title) === normalize(goodBook.title) &&
      (goodBook.author
        ? normalize(book.author) === normalize(goodBook.author)
        : goodBook.pages === book.pages)
    );
  }

  const book1 = goodBooks.find((book) => validateBook(book, parsed.data.book1));
  const book2 = goodBooks.find((book) => validateBook(book, parsed.data.book2));
  const book3 = goodBooks.find((book) => validateBook(book, parsed.data.book3));

  if (!book1 || !book2 || !book3) {
    return {
      error: true,
      message: "Не удалось подтвердить данные аккаунта",
    };
  }

  const hashedPassword = await hash(parsed.data.password);

  await db.$transaction(async (tx) => {
    await tx.$queryRaw`
      SELECT "id" FROM "User" WHERE "id" = ${user.id} FOR UPDATE
    `;
    await tx.user.update({
      where: {
        id: user.id,
      },
      data: {
        hashedPassword,
      },
    });
    await tx.session.deleteMany({ where: { userId: user.id } });
  });

  return {
    error: false,
  };
}

export async function logOut() {
  const { session } = await validateRequest();
  const sessionCookie = lucia.createBlankSessionCookie();

  if (!session) {
    (await cookies()).set(
      sessionCookie.name,
      sessionCookie.value,
      sessionCookie.attributes,
    );
    return { ok: false, error: "Unauthorized" };
  }

  await lucia.invalidateSession(session.id);

  (await cookies()).set(
    sessionCookie.name,
    sessionCookie.value,
    sessionCookie.attributes,
  );
  return { ok: true };
}
