import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  validateRequest: vi.fn(),
  findFirst: vi.fn(),
  create: vi.fn(),
}));

vi.mock("@/lib/server-validate-request", () => ({
  validateRequest: mocks.validateRequest,
}));
vi.mock("@/lib/db", () => ({
  db: {
    book: { findFirst: mocks.findFirst },
    bookLink: { create: mocks.create },
  },
}));

import { POST } from "./route";

const call = (bookId: string) =>
  POST({} as never, { params: Promise.resolve({ bookId }) });

beforeEach(() => {
  vi.clearAllMocks();
});

describe("POST /api/books/[bookId]/links", () => {
  it("returns 401 when signed out", async () => {
    mocks.validateRequest.mockResolvedValue({ user: null, session: null });
    const res = await call("b1");
    expect(res.status).toBe(401);
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("refuses to link a book the user does not own", async () => {
    mocks.validateRequest.mockResolvedValue({ user: { id: "u1" } });
    mocks.findFirst.mockResolvedValue(null);
    const res = await call("someone-elses-book");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Книга не найдена" });
    expect(mocks.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "someone-elses-book", userId: "u1" },
      }),
    );
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("creates a link for the owner's book", async () => {
    mocks.validateRequest.mockResolvedValue({ user: { id: "u1" } });
    mocks.findFirst.mockResolvedValue({ id: "b1" });
    mocks.create.mockResolvedValue({ id: "l1", bookId: "b1" });
    const res = await call("b1");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: "l1", bookId: "b1" });
    expect(mocks.create).toHaveBeenCalledWith({ data: { bookId: "b1" } });
  });
});
