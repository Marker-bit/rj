import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  validateRequest: vi.fn(),
  queryRaw: vi.fn(),
  recFindFirst: vi.fn(),
  bookCreate: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("../server-validate-request", () => ({
  validateRequest: mocks.validateRequest,
}));
vi.mock("../db", () => ({
  db: {
    $transaction: mocks.transaction,
  },
}));

import { saveBookFromRec } from "./books";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.validateRequest.mockResolvedValue({ user: { id: "u1" } });
  mocks.queryRaw.mockResolvedValue([{ id: "u1" }]);
  mocks.transaction.mockImplementation(
    async (cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        $queryRaw: mocks.queryRaw,
        recommendation: { findFirst: mocks.recFindFirst },
        book: { create: mocks.bookCreate },
      }),
  );
});

describe("saveBookFromRec", () => {
  it("queries only published recommendations active today and rejects missing ones", async () => {
    mocks.recFindFirst.mockResolvedValue(null);
    const res = await saveBookFromRec("rec-draft");
    expect(res).toEqual({ error: "Рекомендация не найдена" });
    expect(mocks.queryRaw).toHaveBeenCalledTimes(1);
    expect(mocks.recFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "rec-draft",
          published: true,
        }),
      }),
    );
    expect(mocks.bookCreate).not.toHaveBeenCalled();
  });

  it("rejects duplicate additions and zero-page recommendations", async () => {
    mocks.recFindFirst.mockResolvedValueOnce({
      id: "rec1",
      pages: 300,
      createdBooks: [{ id: "b1" }],
    });
    expect(await saveBookFromRec("rec1")).toEqual({
      error: "Вы уже добавили эту книгу",
    });

    mocks.recFindFirst.mockResolvedValueOnce({
      id: "rec2",
      pages: 0,
      createdBooks: [],
    });
    expect(await saveBookFromRec("rec2")).toEqual({
      error: "У рекомендации некорректное количество страниц",
    });
    expect(mocks.bookCreate).not.toHaveBeenCalled();
  });

  it("serializes concurrent saves for the same user so only one book is created", async () => {
    const created: Array<{ id: string }> = [];
    let lockChain = Promise.resolve();

    mocks.transaction.mockImplementation(
      (cb: (tx: unknown) => Promise<unknown>) => {
        const run = lockChain.then(() =>
          cb({
            $queryRaw: mocks.queryRaw,
            recommendation: {
              findFirst: vi.fn(async () => ({
                id: "rec3",
                title: "Dune",
                author: "Frank Herbert",
                pages: 500,
                coverUrl: null,
                description: "",
                createdBooks: [...created],
              })),
            },
            book: {
              create: vi.fn(async () => {
                const book = { id: `created-${created.length + 1}` };
                created.push(book);
                return book;
              }),
            },
          }),
        );
        lockChain = run.then(
          () => undefined,
          () => undefined,
        );
        return run;
      },
    );

    const [first, second] = await Promise.all([
      saveBookFromRec("rec3"),
      saveBookFromRec("rec3"),
    ]);

    expect(first).toEqual({ id: "created-1" });
    expect(second).toEqual({ error: "Вы уже добавили эту книгу" });
    expect(created).toHaveLength(1);
    expect(mocks.queryRaw).toHaveBeenCalledTimes(2);
  });
});
