import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  validateRequest: vi.fn(),
  lockGroup: vi.fn(),
  transaction: vi.fn(),
  memberFindFirst: vi.fn(),
  suggestionFindFirst: vi.fn(),
  groupBookCreate: vi.fn(),
  suggestionDelete: vi.fn(),
}));

vi.mock("@/lib/server-validate-request", () => ({
  validateRequest: mocks.validateRequest,
}));
vi.mock("@/lib/group-locks", () => ({
  lockGroup: mocks.lockGroup,
}));
vi.mock("@/lib/db", () => ({
  db: {
    $transaction: mocks.transaction,
  },
}));

import { POST } from "./route";

function makeRequest() {
  return new NextRequest("http://localhost:3000/api/groups/g1/suggestion/s1", {
    method: "POST",
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.validateRequest.mockResolvedValue({ user: { id: "u-mod" } });
  mocks.lockGroup.mockResolvedValue(true);
  mocks.transaction.mockImplementation(
    async (cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        groupMember: { findFirst: mocks.memberFindFirst },
        groupBookSuggestion: {
          findFirst: mocks.suggestionFindFirst,
          delete: mocks.suggestionDelete,
        },
        groupBook: { create: mocks.groupBookCreate },
      }),
  );
});

describe("POST /api/groups/[groupId]/suggestion/[suggestionId]", () => {
  it("locks the group, rejects demoted moderators, and performs no writes", async () => {
    mocks.memberFindFirst.mockResolvedValue(null);

    const res = await POST(makeRequest(), {
      params: Promise.resolve({ groupId: "g1", suggestionId: "s1" }),
    });

    expect(res.status).toBe(404);
    expect(mocks.lockGroup).toHaveBeenCalledWith(expect.anything(), "g1");
    expect(mocks.groupBookCreate).not.toHaveBeenCalled();
    expect(mocks.suggestionDelete).not.toHaveBeenCalled();
  });

  it("serializes concurrent approvals under the group lock so only one group book is created", async () => {
    let suggestionExists = true;
    const createdBooks: string[] = [];
    let lockChain = Promise.resolve();

    mocks.transaction.mockImplementation(
      (cb: (tx: unknown) => Promise<unknown>) => {
        const run = lockChain.then(() =>
          cb({
            groupMember: {
              findFirst: vi.fn(async () => ({ id: "m-mod" })),
            },
            groupBookSuggestion: {
              findFirst: vi.fn(async () =>
                suggestionExists
                  ? {
                      id: "s1",
                      groupId: "g1",
                      title: "Dune",
                      author: "Frank Herbert",
                      pages: 500,
                      coverUrl: null,
                      description: "",
                    }
                  : null,
              ),
              delete: vi.fn(async () => {
                suggestionExists = false;
              }),
            },
            groupBook: {
              create: vi.fn(async ({ data }: { data: { title: string } }) => {
                createdBooks.push(data.title);
                return { id: `gb-${createdBooks.length}` };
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
      POST(makeRequest(), {
        params: Promise.resolve({ groupId: "g1", suggestionId: "s1" }),
      }),
      POST(makeRequest(), {
        params: Promise.resolve({ groupId: "g1", suggestionId: "s1" }),
      }),
    ]);

    expect(first.status).toBe(200);
    expect(second.status).toBe(404);
    expect(createdBooks).toEqual(["Dune"]);
    expect(mocks.lockGroup).toHaveBeenCalledTimes(2);
  });
});
