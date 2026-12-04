import { describe, expect, it } from "vitest";
import { isAllowedImageUrl, isBase64ImageDataUrl } from "./image-url";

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
