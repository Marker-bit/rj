import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  queryRaw: vi.fn(),
  sessionCreate: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("@lucia-auth/adapter-prisma", () => ({
  PrismaAdapter: vi.fn(),
}));
vi.mock("lucia", () => ({
  Lucia: vi.fn(),
  generateIdFromEntropySize: vi.fn(() => "generated-session-id"),
}));
vi.mock("./db", () => ({
  db: {
    session: {},
    user: {},
    $transaction: mocks.transaction,
  },
}));

import { createSessionIfPasswordCurrent } from "./auth";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.transaction.mockImplementation(
    async (cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        $queryRaw: mocks.queryRaw,
        session: { create: mocks.sessionCreate },
      }),
  );
});

describe("createSessionIfPasswordCurrent", () => {
  it("locks the user row and creates a session when hashedPassword is unchanged", async () => {
    mocks.queryRaw.mockResolvedValue([{ hashedPassword: "hash-v1" }]);
    mocks.sessionCreate.mockResolvedValue({ id: "generated-session-id" });

    const session = await createSessionIfPasswordCurrent("u1", "hash-v1");
    expect(session).toEqual({ id: "generated-session-id" });
    expect(mocks.queryRaw).toHaveBeenCalledTimes(1);
    expect(mocks.sessionCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          id: "generated-session-id",
          userId: "u1",
        }),
      }),
    );
  });

  it("returns null without creating a session if the password changed concurrently", async () => {
    mocks.queryRaw.mockResolvedValue([{ hashedPassword: "hash-v2" }]);

    const session = await createSessionIfPasswordCurrent("u1", "hash-v1");
    expect(session).toBeNull();
    expect(mocks.sessionCreate).not.toHaveBeenCalled();
  });
});
