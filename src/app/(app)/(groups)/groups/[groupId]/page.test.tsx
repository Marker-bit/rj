// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GroupMemberRole } from "@/generated/prisma/enums";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  transaction: vi.fn(),
  groupFindUnique: vi.fn(),
  groupFindMany: vi.fn(),
  bookFindMany: vi.fn(),
  booksComponent: vi.fn(() => <div data-testid="books" />),
  linkMemberButton: vi.fn(() => <div data-testid="link-member" />),
  addMemberButton: vi.fn(() => <div data-testid="add-member" />),
}));

vi.mock("@/lib/require-user", () => ({
  requireUser: mocks.requireUser,
}));
vi.mock("@/lib/db", () => ({
  db: {
    $transaction: mocks.transaction,
  },
}));
vi.mock("./books", () => ({
  default: mocks.booksComponent,
}));
vi.mock("./link-member-button", () => ({
  LinkMemberButton: mocks.linkMemberButton,
}));
vi.mock("./add-member-button", () => ({
  AddMemberButton: mocks.addMemberButton,
}));
vi.mock("./delete-group-button", () => ({
  DeleteGroupButton: () => null,
}));
vi.mock("./leave-group-button", () => ({
  LeaveGroupButton: () => null,
}));
vi.mock("./member-actions", () => ({
  MemberActions: () => null,
}));
vi.mock("../add-group-button", () => ({
  AddGroupButton: () => null,
}));

import Page from "./page";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue({ id: "u-kicked" });
  mocks.groupFindMany.mockResolvedValue([]);
  mocks.bookFindMany.mockResolvedValue([]);
  mocks.transaction.mockImplementation(
    async (cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        group: {
          findUnique: mocks.groupFindUnique,
          findMany: mocks.groupFindMany,
        },
        book: {
          findMany: mocks.bookFindMany,
        },
      }),
  );
});

describe("Group overview page membership guard", () => {
  it("renders 404 without passing suggestions or invite links when the viewer's membership disappeared between queries", async () => {
    mocks.groupFindUnique.mockResolvedValue({
      id: "g1",
      title: "Secret Club",
      groupBooks: [],
      members: [
        {
          id: "m-creator",
          groupId: "g1",
          userId: "u-creator",
          role: GroupMemberRole.CREATOR,
          showInFeed: true,
          user: {
            id: "u-creator",
            username: "creator",
            firstName: "A",
            lastName: "B",
            avatarUrl: "",
            verified: false,
            books: [],
          },
        },
      ],
      suggestions: [
        {
          id: "s1",
          groupId: "g1",
          memberId: "m-other",
          title: "Private Suggestion",
          author: "Author",
          pages: 100,
          description: "",
          coverUrl: null,
          createdAt: new Date("2025-01-01T00:00:00Z"),
        },
      ],
      inviteLinks: [
        {
          id: "secret-invite-code",
          groupId: "g1",
          createdById: "m-creator",
          createdAt: new Date("2025-01-01T00:00:00Z"),
        },
      ],
    });

    const element = await Page({ params: Promise.resolve({ groupId: "g1" }) });
    const html = renderToStaticMarkup(element);

    expect(html).toContain("404");
    expect(html).not.toContain("Secret Club");
    expect(mocks.transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: "RepeatableRead",
    });
    expect(mocks.booksComponent).not.toHaveBeenCalled();
    expect(mocks.linkMemberButton).not.toHaveBeenCalled();
    expect(mocks.addMemberButton).not.toHaveBeenCalled();
    expect(mocks.groupFindMany).not.toHaveBeenCalled();
  });
});
