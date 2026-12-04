import { describe, expect, it } from "vitest";
import { serializeGroupBookForClient } from "./group-locks";

describe("serializeGroupBookForClient", () => {
  it("strips other members' book IDs and reading history from client props", () => {
    const serialized = serializeGroupBookForClient(
      {
        id: "gb1",
        title: "Dune",
        groupId: "g1",
        book: [
          {
            id: "other-book-id",
            userId: "other-user",
            title: "Other copy",
            readEvents: [{ pagesRead: 420 }, { pagesRead: 100 }],
          },
          {
            id: "my-book-id",
            userId: "me",
            title: "My copy",
            readEvents: [{ pagesRead: 50 }, { pagesRead: 10 }],
          },
          {
            id: "former-member-book",
            userId: "former",
            title: "Former copy",
            readEvents: [{ pagesRead: 99 }],
          },
        ],
      },
      "me",
      new Set(["me", "other-user"]),
    );

    expect("book" in serialized).toBe(false);
    expect(serialized.readersCount).toBe(2);
    expect(serialized.myBook).toEqual({
      id: "my-book-id",
      title: "My copy",
      readEvents: [{ pagesRead: 50 }],
    });
    expect(JSON.stringify(serialized)).not.toContain("other-book-id");
    expect(JSON.stringify(serialized)).not.toContain("420");
    expect(JSON.stringify(serialized)).not.toContain("former-member-book");
  });

  it("returns myBook: null when the signed-in user has not added the book", () => {
    const serialized = serializeGroupBookForClient(
      {
        id: "gb1",
        title: "Dune",
        book: [
          {
            id: "other-book-id",
            userId: "other-user",
            title: "Other copy",
            readEvents: [{ pagesRead: 200 }],
          },
        ],
      },
      "me",
      new Set(["me", "other-user"]),
    );

    expect(serialized.readersCount).toBe(1);
    expect(serialized.myBook).toBeNull();
  });
});
