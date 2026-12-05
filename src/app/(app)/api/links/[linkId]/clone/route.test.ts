import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { validateRequestMock, transactionMock, txMock } = vi.hoisted(() => ({
  validateRequestMock: vi.fn(),
  transactionMock: vi.fn(),
  txMock: {
    bookLink: {
      findUnique: vi.fn(),
    },
    book: {
      create: vi.fn(),
    },
  },
}));

vi.mock("@/lib/server-validate-request", () => ({
  validateRequest: validateRequestMock,
}));

vi.mock("@/lib/db", () => ({
  db: {
    $transaction: transactionMock,
  },
}));

import { POST } from "./route";

describe("POST /api/links/[linkId]/clone", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    validateRequestMock.mockResolvedValue({ user: { id: "viewer-1" } });
    transactionMock.mockImplementation(
      async (callback: (tx: typeof txMock) => Promise<unknown>) =>
        callback(txMock),
    );
  });

  it("reads the share link and source book inside a RepeatableRead transaction before cloning", async () => {
    txMock.bookLink.findUnique.mockResolvedValue({
      id: "link-1",
      book: {
        title: "Shared Book",
        author: "Author Name",
        pages: 320,
        coverUrl: "/book.png",
        description: "Shared notes",
      },
    });
    txMock.book.create.mockResolvedValue({ id: "cloned-book-1" });

    const response = await POST(
      new NextRequest("http://localhost/api/links/link-1/clone", {
        method: "POST",
      }),
      { params: Promise.resolve({ linkId: "link-1" }) },
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ bookId: "cloned-book-1" });
    expect(transactionMock).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: "RepeatableRead",
    });
    expect(txMock.bookLink.findUnique).toHaveBeenCalledWith({
      where: { id: "link-1" },
      include: {
        book: {
          select: {
            title: true,
            author: true,
            pages: true,
            coverUrl: true,
            description: true,
          },
        },
      },
    });
    expect(txMock.book.create).toHaveBeenCalledWith({
      data: {
        title: "Shared Book",
        author: "Author Name",
        pages: 320,
        coverUrl: "/book.png",
        description: "Shared notes",
        userId: "viewer-1",
      },
    });
  });

  it("returns 404 without creating a book when the share link does not exist", async () => {
    txMock.bookLink.findUnique.mockResolvedValue(null);

    const response = await POST(
      new NextRequest("http://localhost/api/links/missing/clone", {
        method: "POST",
      }),
      { params: Promise.resolve({ linkId: "missing" }) },
    );

    expect(response.status).toBe(404);
    expect(transactionMock).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: "RepeatableRead",
    });
    expect(txMock.book.create).not.toHaveBeenCalled();
  });
});
