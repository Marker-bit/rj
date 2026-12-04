import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  validateRequest: vi.fn(),
  recFindFirst: vi.fn(),
  bookCreate: vi.fn(),
}));

vi.mock("../server-validate-request", () => ({
  validateRequest: mocks.validateRequest,
}));
vi.mock("../db", () => ({
  db: {
    recommendation: { findFirst: mocks.recFindFirst },
    book: { create: mocks.bookCreate },
  },
}));

import { saveBookFromRec } from "./books";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.validateRequest.mockResolvedValue({ user: { id: "u1" } });
});

describe("saveBookFromRec", () => {
  it("queries only published recommendations active today and rejects missing ones", async () => {
    mocks.recFindFirst.mockResolvedValue(null);
    const res = await saveBookFromRec("rec-draft");
    expect(res).toEqual({ error: "Рекомендация не найдена" });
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

  it("creates a personal book for a valid active recommendation", async () => {
    mocks.recFindFirst.mockResolvedValue({
      id: "rec3",
      title: "Dune",
      author: "Frank Herbert",
      pages: 500,
      coverUrl: null,
      description: "",
      createdBooks: [],
    });
    mocks.bookCreate.mockResolvedValue({ id: "created-1" });

    expect(await saveBookFromRec("rec3")).toEqual({ id: "created-1" });
  });
});
