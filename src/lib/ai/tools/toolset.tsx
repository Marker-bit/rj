import { tool } from "ai";
import type { User } from "lucia";
import z from "zod";
import { getReadingState, reachedPageCount } from "@/lib/reading-events";
import { recordReadingProgress } from "@/lib/book-progress-write";
import { fetchBooks } from "@/lib/books";
import { db } from "@/lib/db";
import { isAllowedImageUrl } from "@/lib/image-url";
import { endOfDay, isToday } from "date-fns";
import { bookSchema } from "@/lib/validation/schemas";
import { filterSchema, searchBooks } from "@/lib/apis/books";
import { utapi } from "@/app/(app)/api/uploadthing/core";
import { BackgroundColor } from "@/generated/prisma/enums";

export const toolSetForUser = (user: User) => ({
  getAllBooks: tool({
    description: "Посмотреть все книги пользователя",
    inputSchema: z.object({
      orderBy: z
        .enum(["percent", "activity"])
        .default("percent")
        .describe(
          "Сортировка книг: percent - по проценту прочитанности (0% - не прочитано, 100% - полностью прочитано), activity - по дате последнего чтения",
        ),
    }),
    execute: async ({ orderBy }) => {
      const books = await fetchBooks(user.id, {
        orderBy: orderBy,
        all: true,
      });
      return books.map((book) => {
        const { latest, progressPages } = getReadingState(book.readEvents);
        return {
          id: book.id,
          title: book.title,
          author: book.author,
          pages: book.pages,
          lastEvent: latest,
          progressPages,
          collections: book.collections.map((collection) => ({
            id: collection.id,
            name: collection.name,
          })),
          isRead: reachedPageCount(progressPages, book.pages),
          hasCover:
            book.coverUrl !== undefined &&
            book.coverUrl !== "" &&
            book.coverUrl !== null,
          backgroundColor: book.background,
          description: book.description,
          fields: book.fields,
          status: book.status,
        };
      });
    },
  }),
  getBookById: tool({
    description:
      "Информация об одной книге пользователя (включая события чтения)",
    inputSchema: z.object({
      id: z.string().describe("Идентификатор книги"),
    }),
    execute: async ({ id }) => {
      const book = await db.book.findFirst({
        where: {
          id,
          userId: user.id,
        },
        select: {
          id: true,
          title: true,
          author: true,
          pages: true,
          description: true,
          coverUrl: true,
          background: true,
          status: true,
          fields: true,
          collections: {
            select: {
              id: true,
              name: true,
            },
          },
          readEvents: {
            orderBy: {
              pagesRead: "asc",
            },
          },
        },
      });

      if (!book) {
        throw new Error("Книга не найдена");
      }

      return book;
    },
  }),
  createBook: tool({
    description: "Создать книгу для пользователя",
    inputSchema: z.object({
      title: z.string().min(1).max(100).describe("Название книги"),
      author: z.string().min(1).max(100).describe("Автор книги"),
      pages: z
        .number()
        .min(1)
        .max(10000)
        .describe("Количество страниц в книге"),
      coverUrl: z
        .url()
        .optional()
        .describe("URL обложки книги (только books.google.com)"),
      background: z
        .enum(BackgroundColor)
        .describe(
          "Цвет фона книги - указывается пользователем, необязательно. Не спрашивай пользователя о цвете, если он сам его не укажет.",
        ),
      fields: z
        .array(
          z.object({
            title: z.string({ error: "Название поля обязательно" }),
            value: z.string({
              error: "Значение поля обязательно",
            }),
          }),
        )
        .describe("Поля книги - например, ISBN или Издательство"),
    }),
    execute: async ({ title, author, pages, coverUrl, background, fields }) => {
      let coverUrlFinal: string | undefined;
      if (coverUrl) {
        const url = new URL(coverUrl);
        if (
          !isAllowedImageUrl(coverUrl) ||
          url.hostname !== "books.google.com"
        ) {
          throw new Error("URL обложки книги должен быть с books.google.com");
        }

        const result = await utapi.uploadFilesFromUrl({
          url,
          name: "cover.jpg",
          customId: crypto.randomUUID(),
        });

        if (result.error) {
          throw new Error(result.error.message);
        }

        coverUrlFinal = result.data.ufsUrl;
      }
      const book = await db.book.create({
        data: {
          title,
          author,
          pages,
          userId: user.id,
          coverUrl: coverUrlFinal,
          background,
          fields,
        },
      });

      return {
        success: true,
        book: {
          id: book.id,
          title: book.title,
          author: book.author,
          pages: book.pages,
          coverUrl: book.coverUrl ?? undefined,
        },
      };
    },
    needsApproval: true,
  }),
  editBook: tool({
    description: "Редактировать книгу",
    inputSchema: z.object({
      id: z.string().describe("Идентификатор"),
      values: bookSchema
        .extend({
          status: z
            .enum(["NONE", "HIDDEN", "ARCHIVED"])
            .describe(
              "Статус книги - скрытая или в архиве (отложенная на будущее)",
            ),
          coverUrl: z
            .url()
            .optional()
            .describe("URL обложки книги (только books.google.com)"),
          background: z
            .enum(BackgroundColor)
            .describe(
              "Цвет фона книги - указывается пользователем, необязательно. Не спрашивай пользователя о цвете, если он сам его не укажет.",
            ),
        })
        .partial(),
    }),
    execute: async ({ id, values }) => {
      const book = await db.book.findFirst({
        where: {
          id,
          userId: user.id,
        },
        select: {
          id: true,
          title: true,
          author: true,
          pages: true,
          description: true,
          coverUrl: true,
          background: true,
          status: true,
          fields: true,
        },
      });

      if (!book) {
        throw new Error("Книга не найдена");
      }

      let coverUrlFinal: string | undefined;
      if (values.coverUrl) {
        const url = new URL(values.coverUrl);
        if (
          !isAllowedImageUrl(values.coverUrl) ||
          url.hostname !== "books.google.com"
        ) {
          throw new Error("URL обложки книги должен быть с books.google.com");
        }

        const result = await utapi.uploadFilesFromUrl({
          url,
          name: "cover.jpg",
          customId: crypto.randomUUID(),
        });

        if (result.error) {
          throw new Error(result.error.message);
        }

        coverUrlFinal = result.data.ufsUrl;
      }

      const data = {
        ...values,
        ...(coverUrlFinal ? { coverUrl: coverUrlFinal } : {}),
      };

      if (Object.keys(data).length > 0) {
        await db.book.update({
          where: {
            id,
          },
          data,
        });
      }

      return { success: true, book, coverUrl: coverUrlFinal };
    },
    needsApproval: true,
  }),
  deleteBook: tool({
    description: "Удалить книгу пользователя",
    inputSchema: z.object({
      id: z.string().describe("Идентификатор книги"),
    }),
    execute: async ({ id }) => {
      const book = await db.book.findFirst({
        where: {
          id,
          userId: user.id,
        },
      });

      if (!book) {
        return { success: false, error: "Книга не найдена" };
      }

      await db.book.delete({
        where: {
          id,
        },
      });

      return {
        success: true,
        book: {
          id: book.id,
          title: book.title,
          author: book.author,
          pages: book.pages,
        },
      };
    },
    needsApproval: true,
  }),
  createCollection: tool({
    description: "Создать коллекцию книг",
    inputSchema: z.object({
      name: z.string().min(1).max(100).describe("Название коллекции"),
      bookIds: z
        .array(z.string())
        .optional()
        .describe(
          "Идентификаторы книг для добавления в коллекцию (опционально)",
        ),
    }),
    execute: async ({ name, bookIds }) => {
      const books = await Promise.all(
        (bookIds || []).map(async (id) => {
          const book = await db.book.findFirst({
            where: {
              id,
              userId: user.id,
            },
          });

          if (!book) {
            throw new Error(`Книга с идентификатором ${id} не найдена`);
          }

          return book;
        }),
      );

      const collection = await db.collection.create({
        data: {
          name,
          userId: user.id,
          books: {
            connect: books.map((book) => ({ id: book.id })),
          },
        },
      });

      return {
        success: true,
        collection: {
          id: collection.id,
          name: collection.name,
          books: books.map((book) => ({
            id: book.id,
            title: book.title,
            author: book.author,
            pages: book.pages,
          })),
        },
      };
    },
    needsApproval: true,
  }),
  deleteCollection: tool({
    description:
      "Удалить коллекцию пользователя. Книги в коллекции НЕ будут удалены.",
    inputSchema: z.object({
      id: z.string().describe("Идентификатор коллекции"),
    }),
    execute: async ({ id }) => {
      const collection = await db.collection.findFirst({
        where: {
          id,
          userId: user.id,
        },
        include: {
          books: true,
        },
      });

      if (!collection) {
        return { success: false, error: "Коллекция не найдена" };
      }

      await db.collection.delete({
        where: {
          id,
        },
      });

      return {
        success: true,
        collection: {
          id: collection.id,
          name: collection.name,
          books: collection.books.map((book) => ({
            id: book.id,
            title: book.title,
            author: book.author,
            pages: book.pages,
          })),
        },
      };
    },
    needsApproval: true,
  }),
  getAllCollections: tool({
    description: "Посмотреть все коллекции пользователя",
    inputSchema: z.object({}),
    execute: async () => {
      const collections = await db.collection.findMany({
        where: {
          userId: user.id,
        },
        include: {
          books: true,
        },
      });

      return collections.map((collection) => ({
        id: collection.id,
        name: collection.name,
        books: collection.books.map((book) => ({
          id: book.id,
          title: book.title,
          author: book.author,
          pages: book.pages,
        })),
      }));
    },
  }),
  addBookEvent: tool({
    description: "Отметить прочтение книги",
    inputSchema: z.object({
      id: z.string().describe("Идентификатор книги"),
      pagesRead: z
        .number()
        .int()
        .positive()
        .describe("До какой страницы дошли"),
      dateRead: z.iso.date().describe("Дата прочтения в ISO 8601 формате"),
    }),
    execute: async ({ id, pagesRead, dateRead }) => {
      const [year, month, day] = dateRead.split("-").map(Number);
      const date = new Date(year, month - 1, day);
      const today = new Date();
      const todayStart = new Date(
        today.getFullYear(),
        today.getMonth(),
        today.getDate(),
      );

      if (date > todayStart) {
        return {
          success: false,
          error: "Дата прочтения не может быть в будущем",
        };
      }

      const result = await recordReadingProgress({
        bookId: id,
        userId: user.id,
        pagesRead,
        readAt: isToday(date) ? new Date() : endOfDay(date),
      });
      if (result.kind === "not-found") {
        return { success: false, error: "Книга не найдена" };
      }
      if (result.kind === "out-of-range") {
        return {
          success: false,
          error: `Страница не может быть больше количества страниц в книге (${result.pages})`,
        };
      }
      const { event } = result;

      return {
        success: true,
        event: {
          id: event.id,
          pagesRead: event.pagesRead,
          readAt: event.readAt.toISOString(),
        },
      };
    },
    needsApproval: true,
  }),
  undoBookEvent: tool({
    description: "Отменить прочтение книги",
    inputSchema: z.object({
      id: z.string().describe("Идентификатор книги"),
      eventId: z.string().describe("Идентификатор события"),
    }),
    execute: async ({ id, eventId }) => {
      const readEvent = await db.readEvent.findFirst({
        where: {
          id: eventId,
          book: {
            id,
            userId: user.id,
          },
        },
      });

      if (!readEvent) {
        return { success: false, error: "Событие не найдено" };
      }

      await db.readEvent.delete({ where: { id: readEvent.id } });

      return {
        success: true,
        event: {
          id: readEvent.id,
          pagesRead: readEvent.pagesRead,
          readAt: readEvent.readAt.toISOString(),
        },
      };
    },
    needsApproval: true,
  }),
  searchGoogleBooks: tool({
    description:
      "Искать в каталоге Google Books. Предпочтительнее использовать фильтры при поиске определённой книги",
    inputSchema: z.object({
      query: z.union([
        filterSchema.describe("Фильтры"),
        z.string().describe("Простой текстовый запрос"),
      ]),
    }),
    execute: async ({ query }) => {
      try {
        return await searchBooks(query);
      } catch (error) {
        if (error instanceof Error && error.message.includes("429")) {
          throw new Error(
            "Google Books временно недоступен: превышен дневной лимит запросов. Попробуйте позже.",
            { cause: error },
          );
        }

        throw new Error(
          "Не удалось найти книги в Google Books. Попробуйте позже.",
          { cause: error },
        );
      }
    },
  }),
  askUser: tool({
    description:
      "Задать пользователю вопрос и показать варианты ответа. Используй, когда нужно, чтобы пользователь выбрал из нескольких вариантов: например, какую обложку взять, какое издание добавить или как назвать поле. Не используй для подтверждения действий - для этого есть подтверждение инструментов. Вопрос должен быть коротким. Не задавай вопрос, если ответ можно получить инструментами.",
    inputSchema: z.object({
      question: z.string().describe("Короткий вопрос пользователю"),
      hint: z
        .string()
        .optional()
        .describe("Необязательное пояснение под вопросом"),
      options: z
        .array(
          z.object({
            label: z
              .string()
              .describe("Текст варианта, который увидит пользователь"),
            description: z
              .string()
              .optional()
              .describe("Необязательное пояснение под вариантом"),
            value: z
              .string()
              .optional()
              .describe(
                "Ответ, который будет отправлен, если пользователь выберет вариант. По умолчанию совпадает с label. Для варианта с обложкой укажи здесь URL обложки, чтобы потом передать его в coverUrl",
              ),
            coverUrl: z
              .url()
              .optional()
              .describe(
                "URL обложки для визуального выбора (только books.google.com)",
              ),
          }),
        )
        .min(1)
        .max(12)
        .describe("Варианты ответа"),
    }),
    outputSchema: z.object({
      answer: z.string().describe("Ответ, который выбрал пользователь"),
      label: z
        .string()
        .optional()
        .describe("Подпись выбранного варианта для интерфейса"),
    }),
  }),
});
