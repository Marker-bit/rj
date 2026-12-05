// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { FormProvider, useForm } from "react-hook-form";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: string; alt: string }) => {
    if (
      !src.startsWith("/") &&
      !src.startsWith("https://utfs.io/") &&
      !src.startsWith("https://books.google.com/")
    ) {
      throw new Error(`Invalid src prop (${src}) on next/image`);
    }
    return <span data-next-image-src={src} aria-label={alt} />;
  },
}));
vi.mock("@/components/uploadthing", () => ({
  UploadButton: () => <button type="button">Upload</button>,
}));
vi.mock("@/components/ui/simple-tooltip", () => ({
  SimpleTooltip: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
}));

import { BookCoverField } from "./book-fields";

function CoverHarness({ coverUrl }: { coverUrl: string }) {
  const form = useForm({ defaultValues: { coverUrl } });
  return (
    <FormProvider {...form}>
      <BookCoverField />
    </FormProvider>
  );
}

describe("BookCoverField", () => {
  it("renders a fallback preview and keeps the remove button for an unconfigured legacy cover host", () => {
    const html = renderToStaticMarkup(
      <CoverHarness coverUrl="https://legacy.cdn.example/cover.png" />,
    );
    expect(html).toContain("Предпросмотр недоступен");
    expect(html).toContain('aria-label="Удалить обложку"');
    expect(html).not.toContain("data-next-image-src");
  });

  it("renders bundled local covers and allowlisted remote covers normally", () => {
    const localHtml = renderToStaticMarkup(
      <CoverHarness coverUrl="/book.png" />,
    );
    expect(localHtml).toContain('data-next-image-src="/book.png"');
    expect(localHtml).toContain('aria-label="Удалить обложку"');

    const remoteHtml = renderToStaticMarkup(
      <CoverHarness coverUrl="https://utfs.io/f/cover.png" />,
    );
    expect(remoteHtml).toContain(
      'data-next-image-src="https://utfs.io/f/cover.png"',
    );
  });
});
