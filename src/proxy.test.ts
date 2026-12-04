import { describe, expect, it } from "vitest";
import { isPublicRoute } from "./proxy";

describe("isPublicRoute", () => {
  it("allows public profiles, OG images, shared book links, and bundled static image assets", () => {
    expect(isPublicRoute("/profile/alice")).toBe(true);
    expect(isPublicRoute("/profile/alice/og")).toBe(true);
    expect(isPublicRoute("/sharedbook/abc123")).toBe(true);
    expect(isPublicRoute("/auth/login")).toBe(true);
    expect(isPublicRoute("/book.png")).toBe(true);
    expect(isPublicRoute("/images/icons/icon-128x128.png")).toBe(true);
  });

  it("keeps own profile, settings, and app routes protected", () => {
    expect(isPublicRoute("/profile")).toBe(false);
    expect(isPublicRoute("/profile/settings")).toBe(false);
    expect(isPublicRoute("/profile/settings/og")).toBe(false);
    expect(isPublicRoute("/home")).toBe(false);
    expect(isPublicRoute("/books")).toBe(false);
    expect(isPublicRoute("/groups")).toBe(false);
    expect(isPublicRoute("/admin")).toBe(false);
    expect(isPublicRoute("/admin/secret.png")).toBe(false);
    expect(isPublicRoute("/books/cover.png")).toBe(false);
  });
});
