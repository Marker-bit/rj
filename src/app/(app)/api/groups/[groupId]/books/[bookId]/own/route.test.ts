import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  validateRequest: vi.fn(),
  queryRaw: vi.fn(),
  groupBookFindFirst: vi.fn(),
  bookCreate: vi.fn(),
  bookDeleteMany: vi.fn(),
}));

const tx = {
  $queryRaw: mocks.queryRaw,
  groupBook: { findFirst: mocks.groupBookFindFirst },
  book: {
    create: mocks.bookCreate,
    deleteMany: mocks.bookDeleteMany,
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

import { DELETE, POST } from "./route";

const params = { params: Promise.resolve({ groupId: "g1", bookId: "gb1" }) };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.queryRaw.mockResolvedValue([{ id: "g1" }]);
});

describe("/api/groups/[groupId]/books/[bookId]/own", () => {
  it("POST rejects non-members", async () => {
    mocks.validateRequest.mockResolvedValue({ user: { id: "outsider" } });
    mocks.groupBookFindFirst.mockResolvedValue(null);

    const res = await POST({} as never, params);

    expect(res.status).toBe(404);
    expect(mocks.queryRaw).toHaveBeenCalled();
    expect(mocks.groupBookFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          groupId: "g1",
          id: "gb1",
          group: { members: { some: { userId: "outsider" } } },
        },
      }),
    );
    expect(mocks.bookCreate).not.toHaveBeenCalled();
  });

  it("POST rejects duplicate copies for the same user", async () => {
    mocks.validateRequest.mockResolvedValue({ user: { id: "u1" } });
    mocks.groupBookFindFirst.mockResolvedValue({
      id: "gb1",
      book: [{ id: "existing" }],
    });

    const res = await POST({} as never, params);

    expect(res.status).toBe(400);
    expect(mocks.bookCreate).not.toHaveBeenCalled();
  });

  it("DELETE rejects non-members", async () => {
    mocks.validateRequest.mockResolvedValue({ user: { id: "outsider" } });
    mocks.groupBookFindFirst.mockResolvedValue(null);

    const res = await DELETE({} as never, params);

    expect(res.status).toBe(404);
    expect(mocks.bookDeleteMany).not.toHaveBeenCalled();
  });
});
