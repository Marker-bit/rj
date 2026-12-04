// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  toastError: vi.fn(),
  revalidate: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: {
    error: mocks.toastError,
  },
}));
vi.mock("@/lib/actions/revalidate", () => ({
  revalidate: mocks.revalidate,
}));
vi.mock("@/components/ui/drawer-dialog", () => ({
  DrawerDialog: ({
    open,
    children,
  }: {
    open: boolean;
    children: React.ReactNode;
  }) => (open ? <div>{children}</div> : null),
}));
vi.mock("@/components/ui/dialog", () => ({
  DialogHeader: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  DialogTitle: ({ children }: { children: React.ReactNode }) => (
    <h2>{children}</h2>
  ),
}));
vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: string; alt: string }) => (
    <span data-next-image-src={src} aria-label={alt} />
  ),
}));
vi.mock("@/components/uploadthing", () => ({
  UploadButton: () => <button type="button">Upload</button>,
}));
vi.mock("@/components/ui/simple-tooltip", () => ({
  SimpleTooltip: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
}));

import { EditGroupBookModal } from "./edit-group-book-modal";

const sampleBook = {
  id: "gb1",
  groupId: "g1",
  title: "Old Title",
  author: "Author",
  pages: 200,
  description: "Desc",
  coverUrl: "/book.png",
  addedById: "m1",
  createdAt: new Date("2025-01-01T00:00:00Z"),
  group: {
    id: "g1",
    title: "Group",
    description: null,
    createdAt: new Date("2025-01-01T00:00:00Z"),
  },
};

let container: HTMLDivElement;

beforeEach(() => {
  vi.clearAllMocks();
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
});

afterEach(() => {
  container.remove();
  vi.unstubAllGlobals();
});

describe("EditGroupBookModal", () => {
  it("keeps the dialog open, retains the draft, and preserves coverBaseline when PATCH returns 404", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "Недостаточно прав" }), {
          status: 404,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true }), { status: 200 }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const setOpen = vi.fn();
    const queryClient = new QueryClient({
      defaultOptions: { mutations: { retry: false } },
    });
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <EditGroupBookModal open setOpen={setOpen} book={sampleBook} />
        </QueryClientProvider>,
      );
    });

    // Clear the legacy cover so coverUrl differs from baseline, then submit while PATCH fails (404)
    const removeButton = container.querySelector(
      'button[aria-label="Удалить обложку"]',
    ) as HTMLButtonElement;
    expect(removeButton).not.toBeNull();
    await act(async () => {
      removeButton.click();
    });

    const form = container.querySelector("form") as HTMLFormElement;
    await act(async () => {
      form.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      );
    });
    await act(async () => {
      await Promise.resolve();
    });

    // Dialog stayed open, error was surfaced, and coverUrl was NOT marked saved
    expect(setOpen).not.toHaveBeenCalled();
    expect(mocks.toastError).toHaveBeenCalledTimes(1);
    const firstBody = JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string);
    expect(firstBody.coverUrl).toBe("");

    // Retrying submit still sends coverUrl: "" (baseline was NOT advanced by the failed 404)
    await act(async () => {
      form.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      );
    });
    await act(async () => {
      await Promise.resolve();
    });

    const secondBody = JSON.parse(fetchMock.mock.calls[1]?.[1]?.body as string);
    expect(secondBody.coverUrl).toBe("");
    expect(setOpen).toHaveBeenCalledWith(false);

    await act(async () => {
      root.unmount();
    });
  });
});
