import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  validateRequest: vi.fn(),
  groupBookUpdateMany: vi.fn(),
}));

vi.mock("@/lib/server-validate-request", () => ({
  validateRequest: mocks.validateRequest,
}));
vi.mock("@/lib/db", () => ({
  db: {
    groupBook: {
      updateMany: mocks.groupBookUpdateMany,
    },
  },
}));

import { PATCH } from "./route";

function makePatchRequest(body: Record<string, unknown>) {
  return new NextRequest("http://localhost:3000/api/groups/g1/books/gb1", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.validateRequest.mockResolvedValue({ user: { id: "u1" } });
  mocks.groupBookUpdateMany.mockResolvedValue({ count: 1 });
});

describe("PATCH /api/groups/[groupId]/books/[bookId]", () => {
  it("preserves omitted description and coverUrl instead of overwriting them", async () => {
    const res = await PATCH(
      makePatchRequest({ title: "Updated", author: "Author", pages: 250 }),
      { params: Promise.resolve({ groupId: "g1", bookId: "gb1" }) },
    );

    expect(res.status).toBe(200);
    const call = mocks.groupBookUpdateMany.mock.calls[0]?.[0];
    expect(call?.data).toEqual({
      title: "Updated",
      author: "Author",
      pages: 250,
    });
    expect("description" in call.data).toBe(false);
    expect("coverUrl" in call.data).toBe(false);
  });

  it("allows explicitly clearing description and coverUrl with empty string or null", async () => {
    const resEmpty = await PATCH(
      makePatchRequest({
        title: "Updated",
        author: "Author",
        pages: 250,
        description: "",
        coverUrl: "",
      }),
      { params: Promise.resolve({ groupId: "g1", bookId: "gb1" }) },
    );
    expect(resEmpty.status).toBe(200);
    expect(mocks.groupBookUpdateMany.mock.calls[0]?.[0]?.data).toEqual({
      title: "Updated",
      author: "Author",
      pages: 250,
      description: "",
      coverUrl: null,
    });

    const resNull = await PATCH(
      makePatchRequest({
        title: "Updated",
        author: "Author",
        pages: 250,
        coverUrl: null,
      }),
      { params: Promise.resolve({ groupId: "g1", bookId: "gb1" }) },
    );
    expect(resNull.status).toBe(200);
    expect(mocks.groupBookUpdateMany.mock.calls[1]?.[0]?.data).toEqual({
      title: "Updated",
      author: "Author",
      pages: 250,
      coverUrl: null,
    });
  });

  it("rejects untrusted coverUrl hosts with 400", async () => {
    const res = await PATCH(
      makePatchRequest({
        title: "Updated",
        author: "Author",
        pages: 250,
        coverUrl: "https://evil.example/cover.png",
      }),
      { params: Promise.resolve({ groupId: "g1", bookId: "gb1" }) },
    );
    expect(res.status).toBe(400);
    expect(mocks.groupBookUpdateMany).not.toHaveBeenCalled();
  });
});
