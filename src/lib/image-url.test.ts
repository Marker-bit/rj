import { describe, expect, it, vi } from "vitest";
import {
  fetchAllowedImageDataUrl,
  isAllowedImageUrl,
  isBase64ImageDataUrl,
  isRenderableImageSrc,
  isSafeLocalImagePath,
} from "./image-url";

describe("isAllowedImageUrl", () => {
  it("allows configured image hosts", () => {
    expect(isAllowedImageUrl("https://utfs.io/f/abc.png")).toBe(true);
    expect(isAllowedImageUrl("https://abc123.ufs.sh/f/cover.jpg")).toBe(true);
    expect(
      isAllowedImageUrl("https://blob.public.vercel-storage.com/a.webp"),
    ).toBe(true);
    expect(
      isAllowedImageUrl("https://books.google.com/books/content?id=1"),
    ).toBe(true);
    expect(
      isAllowedImageUrl("http://books.google.com/books/content?id=1"),
    ).toBe(true);
  });

  it("rejects internal, metadata, credentialed, or unconfigured URLs", () => {
    for (const bad of [
      "",
      "not-a-url",
      "http://169.254.169.254/latest/meta-data/",
      "http://127.0.0.1:8080/secret",
      "https://evil.example.com/a.png",
      "http://utfs.io/f/abc.png",
      "https://a.b.ufs.sh/f/abc.png",
      "https://utfs.io:8443/f/abc.png",
      "https://user:pass@utfs.io/f/abc.png",
      "javascript:alert(1)",
    ]) {
      expect(isAllowedImageUrl(bad)).toBe(false);
    }
  });
});

describe("isSafeLocalImagePath / isRenderableImageSrc", () => {
  it("allows safe bundled local asset paths for rendering without relaxing isAllowedImageUrl", () => {
    expect(isSafeLocalImagePath("/book.png")).toBe(true);
    expect(isSafeLocalImagePath("/images/icons/icon-128x128.png")).toBe(true);
    expect(isRenderableImageSrc("/book.png")).toBe(true);
    expect(isRenderableImageSrc("https://utfs.io/f/abc.png")).toBe(true);
    expect(isAllowedImageUrl("/book.png")).toBe(false);
  });

  it("rejects protocol-relative, traversal, query, and unconfigured host URLs", () => {
    for (const bad of [
      "//evil.example/book.png",
      "/../secret.png",
      "/images/../secret.png",
      "/admin/secret.png",
      "/books/cover.png",
      "/book.png?next=1",
      "/book.png#hash",
      "/book.html",
      "book.png",
      "https://legacy.cdn.example/cover.png",
    ]) {
      expect(isSafeLocalImagePath(bad)).toBe(false);
      expect(isRenderableImageSrc(bad)).toBe(false);
    }
  });
});

describe("isBase64ImageDataUrl", () => {
  it("accepts valid base64 image data URIs", () => {
    expect(
      isBase64ImageDataUrl("data:image/png;base64,iVBORw0KGgoAAAANSUhEUg=="),
    ).toBe(true);
    expect(isBase64ImageDataUrl("data:image/jpeg;base64,/9j/4AAQ")).toBe(true);
  });

  it("rejects remote URLs and non-image data URIs", () => {
    expect(isBase64ImageDataUrl("http://169.254.169.254/latest")).toBe(false);
    expect(isBase64ImageDataUrl("https://utfs.io/f/abc.png")).toBe(false);
    expect(isBase64ImageDataUrl("data:image/svg+xml;base64,PHN2Zz4=")).toBe(
      false,
    );
    expect(isBase64ImageDataUrl("")).toBe(false);
  });
});

describe("fetchAllowedImageDataUrl", () => {
  it("fetches an allowlisted image with redirect: error and returns a data URL", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: { "content-type": "image/png; charset=utf-8" },
      }),
    );

    const dataUrl = await fetchAllowedImageDataUrl(
      "https://utfs.io/f/avatar.png",
      mockFetch as unknown as typeof fetch,
    );

    expect(mockFetch).toHaveBeenCalledWith(
      "https://utfs.io/f/avatar.png",
      expect.objectContaining({ redirect: "error" }),
    );
    expect(dataUrl).toBe("data:image/png;base64,AQID");
  });

  it("returns null on redirects, disallowed hosts, SVG, or oversized responses", async () => {
    const redirectFetch = vi
      .fn()
      .mockRejectedValue(new TypeError("redirect error"));
    expect(
      await fetchAllowedImageDataUrl(
        "https://utfs.io/f/redirect.png",
        redirectFetch as unknown as typeof fetch,
      ),
    ).toBeNull();

    const svgFetch = vi.fn().mockResolvedValue(
      new Response("<svg/>", {
        status: 200,
        headers: { "content-type": "image/svg+xml" },
      }),
    );
    expect(
      await fetchAllowedImageDataUrl(
        "https://utfs.io/f/evil.svg",
        svgFetch as unknown as typeof fetch,
      ),
    ).toBeNull();

    const hugeFetch = vi.fn().mockResolvedValue(
      new Response(new Uint8Array(10), {
        status: 200,
        headers: {
          "content-type": "image/png",
          "content-length": "5000000",
        },
      }),
    );
    expect(
      await fetchAllowedImageDataUrl(
        "https://utfs.io/f/huge.png",
        hugeFetch as unknown as typeof fetch,
      ),
    ).toBeNull();

    expect(
      await fetchAllowedImageDataUrl(
        "http://169.254.169.254/latest",
        svgFetch as unknown as typeof fetch,
      ),
    ).toBeNull();
  });

  it("aborts streaming early when decoded bytes exceed 2MB without Content-Length", async () => {
    let chunksSent = 0;
    let canceled = false;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        chunksSent += 1;
        controller.enqueue(new Uint8Array(600_000));
      },
      cancel() {
        canceled = true;
      },
    });
    const streamFetch = vi.fn().mockResolvedValue(
      new Response(stream, {
        status: 200,
        headers: { "content-type": "image/png" },
      }),
    );

    const result = await fetchAllowedImageDataUrl(
      "https://utfs.io/f/stream.png",
      streamFetch as unknown as typeof fetch,
    );

    expect(result).toBeNull();
    expect(canceled).toBe(true);
    expect(chunksSent).toBeLessThanOrEqual(5);
  });
});
