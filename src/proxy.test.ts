import { describe, expect, it } from "vitest";
import { isPublicRoute } from "./proxy";

describe("isPublicRoute", () => {
  it("allows public profiles, OG images, and shared book links", () => {
    expect(isPublicRoute("/profile/alice")).toBe(true);
    expect(isPublicRoute("/profile/alice/og")).toBe(true);
    expect(isPublicRoute("/sharedbook/abc123")).toBe(true);
    expect(isPublicRoute("/auth/login")).toBe(true);
  });

  it("keeps own profile, settings, and app routes protected", () => {
    expect(isPublicRoute("/profile")).toBe(false);
    expect(isPublicRoute("/profile/settings")).toBe(false);
    expect(isPublicRoute("/profile/settings/og")).toBe(false);
    expect(isPublicRoute("/home")).toBe(false);
    expect(isPublicRoute("/books")).toBe(false);
    expect(isPublicRoute("/groups")).toBe(false);
    expect(isPublicRoute("/admin")).toBe(false);
  });
});
