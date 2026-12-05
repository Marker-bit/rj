"use server";

import { subHours } from "date-fns";
import YAML from "yaml";
import { z } from "zod";
import { defaultBookOrder } from "../book-order";
import { db } from "../db";
import type { exportDefaultItems } from "../export";
import { validateRequest } from "../server-validate-request";

type ExportDataType = (typeof exportDefaultItems)[number]["value"];

type RequestedData = {
  data: ExportDataType[];
  format: "json" | "yaml";
};

const exportRequestSchema = z.object({
  data: z.array(z.enum(["books", "journal", "groups"])).min(1),
  format: z.enum(["json", "yaml"]),
});

export async function exportData(requestedData: RequestedData) {
  const { user } = await validateRequest();
  if (!user) {
    return { error: "Не авторизован" };
  }

  const parsed = exportRequestSchema.safeParse(requestedData);
  if (!parsed.success) {
    return { error: "Некорректные параметры экспорта" };
  }

  const { data, format } = parsed.data;
  const now = new Date();
  const cutoff = subHours(now, 48);

  const userDb = await db.user.findUnique({
    where: { id: user.id },
    select: { lastExport: true },
  });
  if (userDb?.lastExport && userDb.lastExport > cutoff) {
    return {
      error: "Вы не можете экспортировать данные, 48 часов ещё не прошло",
    };
  }

  let results: Record<string, unknown> = {};
  if (data.includes("books")) {
    const { fetchBooks } = await import("../books");
    results = {
      ...results,
      books: await fetchBooks(user.id, {
        orderBy: defaultBookOrder,
        all: true,
      }),
    };
  }

  if (data.includes("journal")) {
    results = {
      ...results,
      journal: await db.readEvent.findMany({
        where: {
          book: {
            userId: user.id,
          },
        },
        include: {
          book: {
            select: {
              id: true,
              title: true,
              author: true,
            },
          },
        },
        orderBy: {
          readAt: "desc",
        },
      }),
    };
  }

  if (data.includes("groups")) {
    const groups = await db.$transaction(
      async (tx) => {
        const rows = await tx.group.findMany({
          where: { members: { some: { userId: user.id } } },
          include: {
            members: {
              include: {
                user: {
                  select: {
                    username: true,
                    firstName: true,
                    lastName: true,
                  },
                },
              },
            },
          },
        });
        return rows.filter((g) => g.members.some((m) => m.userId === user.id));
      },
      { isolationLevel: "RepeatableRead" },
    );
    results = {
      ...results,
      groups,
    };
  }

  const text =
    format === "json"
      ? JSON.stringify(results, null, 2)
      : YAML.stringify(results);

  const claimed = await db.user.updateMany({
    where: {
      id: user.id,
      OR: [{ lastExport: null }, { lastExport: { lte: cutoff } }],
    },
    data: { lastExport: now },
  });
  if (claimed.count === 0) {
    return {
      error: "Вы не можете экспортировать данные, 48 часов ещё не прошло",
    };
  }

  return { data: text };
}
