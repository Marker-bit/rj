import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetRateLimitBucketsForTest } from "../rate-limit";

const mocks = vi.hoisted(() => ({
  headers: vi.fn(),
  cookies: vi.fn(),
  userFindUnique: vi.fn(),
  userUpdate: vi.fn(),
  sessionDeleteMany: vi.fn(),
  transaction: vi.fn(),
  hash: vi.fn(),
}));

vi.mock("next/headers", () => ({
  headers: mocks.headers,
  cookies: mocks.cookies,
}));
vi.mock("@node-rs/argon2", () => ({
  hash: mocks.hash,
}));
vi.mock("../db", () => ({
  db: {
    user: {
      findUnique: mocks.userFindUnique,
      update: mocks.userUpdate,
    },
    session: {
      deleteMany: mocks.sessionDeleteMany,
    },
    $transaction: mocks.transaction,
  },
}));
vi.mock("../auth", () => ({
  lucia: {
    invalidateSession: vi.fn(),
    createBlankSessionCookie: vi.fn(() => ({
      name: "auth_session",
      value: "",
      attributes: {},
    })),
  },
}));

import { resetPassword } from "./auth";

const validPayload = {
  username: "@alice",
  password: "newpassword123",
  book1: { title: "Book One", author: "Author A" },
  book2: { title: "Book Two", pages: 200 },
  book3: { title: "Book Three", author: "Author C" },
};

const userWithThreeBooks = {
  id: "u1",
  books: [
    { title: "Book One", author: "Author A", pages: 100, groupBookId: null },
    { title: "Book Two", author: "Author B", pages: 200, groupBookId: null },
    { title: "Book Three", author: "Author C", pages: 300, groupBookId: null },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  resetRateLimitBucketsForTest();
  mocks.headers.mockResolvedValue(new Headers({ "x-real-ip": "203.0.113.5" }));
  mocks.hash.mockResolvedValue("hashed-pw");
  mocks.transaction.mockResolvedValue([]);
});

describe("resetPassword", () => {
  it("returns the same generic error without failedBooks for unknown users, <3 books, and wrong books", async () => {
    mocks.userFindUnique.mockResolvedValueOnce(null);
    const missingRes = await resetPassword(validPayload);
    expect(missingRes).toEqual({
      error: true,
      message: "Не удалось подтвердить данные аккаунта",
    });

    mocks.userFindUnique.mockResolvedValueOnce({
      id: "u1",
      books: userWithThreeBooks.books.slice(0, 2),
    });
    const tooFewRes = await resetPassword(validPayload);
    expect(tooFewRes).toEqual(missingRes);

    mocks.userFindUnique.mockResolvedValueOnce(userWithThreeBooks);
    const mismatchRes = await resetPassword({
      ...validPayload,
      book2: { title: "Book Two", pages: 999 },
    });
    expect(mismatchRes).toEqual(missingRes);
    expect("failedBooks" in mismatchRes).toBe(false);
  });

  it("strips leading @, rejects duplicate titles, and updates password + clears sessions atomically", async () => {
    const dupRes = await resetPassword({
      ...validPayload,
      book2: { title: "  book   one ", author: "Author A" },
    });
    expect(dupRes.error).toBe(true);
    expect(mocks.userFindUnique).not.toHaveBeenCalled();

    mocks.userFindUnique.mockResolvedValue(userWithThreeBooks);
    const okRes = await resetPassword(validPayload);
    expect(okRes).toEqual({ error: false });
    expect(mocks.userFindUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { username: "alice" } }),
    );
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    expect(mocks.sessionDeleteMany).toHaveBeenCalledWith({
      where: { userId: "u1" },
    });
  });

  it("does not charge the account bucket when rejected by the IP limit", async () => {
    process.env.TRUST_PROXY = "true";
    try {
      mocks.headers.mockResolvedValue(
        new Headers({ "x-real-ip": "198.51.100.1" }),
      );
      mocks.userFindUnique.mockResolvedValue(null);

      // Exhaust IP limit (10) using unrelated usernames
      await Promise.all(
        Array.from({ length: 10 }, (_, i) =>
          resetPassword({ ...validPayload, username: `other_${i}` }),
        ),
      );

      // Now attacker's IP is rate-limited; attempts targeting victim must NOT consume victim's bucket
      const blockedRes = await resetPassword({
        ...validPayload,
        username: "victim",
      });
      expect(blockedRes.message).toContain("Слишком много попыток");

      // Legitimate user from another IP still has full account budget
      mocks.headers.mockResolvedValue(
        new Headers({ "x-real-ip": "198.51.100.2" }),
      );
      mocks.userFindUnique.mockResolvedValue(userWithThreeBooks);
      const legitRes = await resetPassword({
        ...validPayload,
        username: "victim",
      });
      expect(legitRes).toEqual({ error: false });
    } finally {
      delete process.env.TRUST_PROXY;
    }
  });
});
