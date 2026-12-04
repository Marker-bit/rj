import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  validateRequest: vi.fn(),
  groupBookFindFirst: vi.fn(),
  bookFindFirst: vi.fn(),
  bookUpdateMany: vi.fn(),
}));

vi.mock("@/lib/server-validate-request", () => ({
  validateRequest: mocks.validateRequest,
}));
vi.mock("@/lib/db", () => ({
  db: {
    groupBook: { findFirst: mocks.groupBookFindFirst },
    book: {
      findFirst: mocks.bookFindFirst,
      updateMany: mocks.bookUpdateMany,
    },
  },
}));

import { POST } from "./route";

const call = (body: unknown) =>
  POST(
    {
      json: vi.fn().mockResolvedValue(body),
    } as never,
    { params: Promise.resolve({ groupId: "g1", bookId: "gb1" }) },
  );

beforeEach(() => {
  vi.clearAllMocks();
});

describe("POST /api/groups/[groupId]/books/[bookId]/bind-book", () => {
  it("refuses to bind another user's book", async () => {
    mocks.validateRequest.mockResolvedValue({ user: { id: "u1" } });
    mocks.groupBookFindFirst.mockResolvedValue({ id: "gb1", book: [] });
    mocks.bookFindFirst.mockResolvedValue(null);

    const res = await call({ bookId: "victims-book" });

    expect(res.status).toBe(404);
    expect(mocks.bookFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "victims-book", userId: "u1" },
      }),
    );
    expect(mocks.bookUpdateMany).not.toHaveBeenCalled();
  });

  it("binds a book owned by the caller when unbound", async () => {
    mocks.validateRequest.mockResolvedValue({ user: { id: "u1" } });
    mocks.groupBookFindFirst.mockResolvedValue({ id: "gb1", book: [] });
    mocks.bookFindFirst.mockResolvedValue({ id: "my-book", groupBookId: null });
    mocks.bookUpdateMany.mockResolvedValue({ count: 1 });

    const res = await call({ bookId: "my-book" });

    expect(res.status).toBe(200);
    expect(mocks.bookUpdateMany).toHaveBeenCalledWith({
      where: { id: "my-book", userId: "u1", groupBookId: null },
      data: { groupBookId: "gb1" },
    });
  });
});
