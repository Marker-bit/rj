// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { GroupMemberRole } from "@/generated/prisma/enums";

vi.mock("next/dynamic", () => ({
  default: () => () => null,
}));
vi.mock("@/components/ui/drawer-dialog", () => ({
  DrawerDialog: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));
vi.mock("@/components/ui/dialog", () => ({
  DialogHeader: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  DialogTitle: ({ children }: { children: React.ReactNode }) => (
    <h2>{children}</h2>
  ),
}));
vi.mock("./suggestion", () => ({
  Suggestion: ({ suggestion }: { suggestion: { title: string } }) => (
    <div data-testid="suggestion-item">{suggestion.title}</div>
  ),
}));

import { BookSuggestions } from "./book-suggestions";

describe("BookSuggestions", () => {
  it("renders all server-filtered suggestions even when attached to another legacy membership row", () => {
    const html = renderToStaticMarkup(
      <BookSuggestions
        member={{
          id: "member-row-1",
          groupId: "g1",
          userId: "u1",
          role: GroupMemberRole.MEMBER,
          showInFeed: true,
        }}
        suggestions={[
          {
            id: "s1",
            groupId: "g1",
            memberId: "member-row-1",
            title: "From Primary Row",
            author: "Author 1",
            pages: 100,
            description: "",
            coverUrl: null,
            createdAt: new Date("2025-01-01T00:00:00Z"),
          },
          {
            id: "s2",
            groupId: "g1",
            memberId: "member-row-2",
            title: "From Legacy Row",
            author: "Author 2",
            pages: 200,
            description: "",
            coverUrl: null,
            createdAt: new Date("2025-01-02T00:00:00Z"),
          },
        ]}
      />,
    );

    expect(html).toContain("From Primary Row");
    expect(html).toContain("From Legacy Row");
  });
});
