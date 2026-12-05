import { subHours } from "date-fns";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  validateRequest: vi.fn(),
  userFindUnique: vi.fn(),
  userUpdateMany: vi.fn(),
  fetchBooks: vi.fn(),
  readEventFindMany: vi.fn(),
  groupFindMany: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("../server-validate-request", () => ({
  validateRequest: mocks.validateRequest,
}));
vi.mock("../books", () => ({
  fetchBooks: mocks.fetchBooks,
}));
vi.mock("../db", () => ({
  db: {
    user: {
      findUnique: mocks.userFindUnique,
      updateMany: mocks.userUpdateMany,
    },
    readEvent: { findMany: mocks.readEventFindMany },
    group: { findMany: mocks.groupFindMany },
    $transaction: mocks.transaction,
  },
}));

import { exportData } from "./export";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.validateRequest.mockResolvedValue({ user: { id: "u1" } });
  mocks.transaction.mockImplementation(
    async (cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        group: { findMany: mocks.groupFindMany },
      }),
  );
});

describe("exportData", () => {
  it("rejects empty/invalid export requests without touching lastExport", async () => {
    const res = await exportData({ data: [], format: "json" });
    expect(res.error).toBeDefined();
    expect(mocks.userUpdateMany).not.toHaveBeenCalled();
  });

  it("blocks exports within 48 hours of lastExport", async () => {
    mocks.userFindUnique.mockResolvedValue({
      lastExport: subHours(new Date(), 10),
    });

    const res = await exportData({ data: ["books"], format: "json" });
    expect(res.error).toContain("48");
    expect(mocks.fetchBooks).not.toHaveBeenCalled();
    expect(mocks.userUpdateMany).not.toHaveBeenCalled();
  });

  it("exports all books (including finished/archived) and claims cooldown atomically", async () => {
    mocks.userFindUnique.mockResolvedValue({
      lastExport: subHours(new Date(), 49),
    });
    mocks.fetchBooks.mockResolvedValue([{ id: "b1", title: "Archived Book" }]);
    mocks.userUpdateMany.mockResolvedValue({ count: 1 });

    const res = await exportData({ data: ["books"], format: "json" });

    expect(res.error).toBeUndefined();
    expect(mocks.fetchBooks).toHaveBeenCalledWith(
      "u1",
      expect.objectContaining({ all: true }),
    );
    expect(JSON.parse(res.data!)).toEqual({
      books: [{ id: "b1", title: "Archived Book" }],
    });
  });

  it("rejects concurrent export when atomic lastExport claim fails", async () => {
    mocks.userFindUnique.mockResolvedValue({ lastExport: null });
    mocks.fetchBooks.mockResolvedValue([]);
    mocks.userUpdateMany.mockResolvedValue({ count: 0 });

    const res = await exportData({ data: ["books"], format: "json" });

    expect(res.error).toContain("48");
    expect(res.data).toBeUndefined();
  });

  it("reads exported groups and rosters in a RepeatableRead snapshot", async () => {
    mocks.userFindUnique.mockResolvedValue({ lastExport: null });
    mocks.groupFindMany.mockResolvedValue([
      { id: "g1", title: "Club", members: [{ userId: "u1" }] },
    ]);
    mocks.userUpdateMany.mockResolvedValue({ count: 1 });

    const res = await exportData({ data: ["groups"], format: "json" });

    expect(res.error).toBeUndefined();
    expect(mocks.transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: "RepeatableRead",
    });
    expect(JSON.parse(res.data!)).toEqual({
      groups: [{ id: "g1", title: "Club", members: [{ userId: "u1" }] }],
    });
  });
});
