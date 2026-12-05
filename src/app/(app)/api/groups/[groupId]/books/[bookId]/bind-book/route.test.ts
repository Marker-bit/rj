import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  validateRequest: vi.fn(),
  queryRaw: vi.fn(),
  groupBookFindFirst: vi.fn(),
  bookFindFirst: vi.fn(),
  bookUpdateMany: vi.fn(),
}));

const tx = {
  $queryRaw: mocks.queryRaw,
  groupBook: { findFirst: mocks.groupBookFindFirst },
  book: {
    findFirst: mocks.bookFindFirst,
    updateMany: mocks.bookUpdateMany,
  },
};

vi.mock("@/lib/server-validate-request", () => ({
  validateRequest: mocks.validateRequest,
}));
vi.mock("@/lib/db", () => ({
  db: {
    $transaction: vi.fn((fn: (client: typeof tx) => unknown) => fn(tx)),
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
  mocks.validateRequest.mockResolvedValue({ user: { id: "u1" } });
  mocks.queryRaw.mockResolvedValue([{ id: "g1" }]);
});

describe("POST /api/groups/[groupId]/books/[bookId]/bind-book", () => {
  it("rejects invalid JSON or empty bookId", async () => {
    const badJson = await POST(
      { json: vi.fn().mockRejectedValue(new SyntaxError("bad")) } as never,
      { params: Promise.resolve({ groupId: "g1", bookId: "gb1" }) },
    );
    expect(badJson.status).toBe(400);

    const empty = await call({ bookId: "   " });
    expect(empty.status).toBe(400);
  });

  it("rejects non-member callers with 404", async () => {
    mocks.groupBookFindFirst.mockResolvedValue(null);
    const res = await call({ bookId: "my-book" });
    expect(res.status).toBe(404);
    expect(mocks.bookUpdateMany).not.toHaveBeenCalled();
  });

  it("rejects when caller already has a copy of the group book", async () => {
    mocks.groupBookFindFirst.mockResolvedValue({
      id: "gb1",
      book: [{ id: "existing" }],
    });
    const res = await call({ bookId: "my-book" });
    expect(res.status).toBe(400);
    expect(mocks.bookUpdateMany).not.toHaveBeenCalled();
  });

  it("refuses to bind another user's book", async () => {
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

  it("rejects a book already bound to another group", async () => {
    mocks.groupBookFindFirst.mockResolvedValue({ id: "gb1", book: [] });
    mocks.bookFindFirst.mockResolvedValue({
      id: "my-book",
      groupBookId: "other-gb",
    });

    const res = await call({ bookId: "my-book" });

    expect(res.status).toBe(400);
    expect(mocks.bookUpdateMany).not.toHaveBeenCalled();
  });

  it("binds a book owned by the caller when unbound inside locked transaction", async () => {
    mocks.groupBookFindFirst.mockResolvedValue({ id: "gb1", book: [] });
    mocks.bookFindFirst.mockResolvedValue({ id: "my-book", groupBookId: null });
    mocks.bookUpdateMany.mockResolvedValue({ count: 1 });

    const res = await call({ bookId: "my-book" });

    expect(res.status).toBe(200);
    expect(mocks.queryRaw).toHaveBeenCalled();
    expect(mocks.bookUpdateMany).toHaveBeenCalledWith({
      where: { id: "my-book", userId: "u1", groupBookId: null },
      data: { groupBookId: "gb1" },
    });
  });
});
