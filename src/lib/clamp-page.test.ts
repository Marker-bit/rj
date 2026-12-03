import { describe, expect, it } from "vitest";
import { clampPage } from "./clamp-page";

describe("clampPage", () => {
  it("defaults to 1 when missing or non-numeric", () => {
    expect(clampPage(undefined, 5)).toBe(1);
    expect(clampPage("", 5)).toBe(1);
    expect(clampPage("abc", 5)).toBe(1);
  });

  it("returns a valid page unchanged", () => {
    expect(clampPage("3", 5)).toBe(3);
  });

  it("clamps below 1 and above totalPages", () => {
    expect(clampPage("0", 5)).toBe(1);
    expect(clampPage("-4", 5)).toBe(1);
    expect(clampPage("9", 5)).toBe(5);
  });

  it("stays at 1 when there are no pages", () => {
    expect(clampPage(undefined, 0)).toBe(1);
    expect(clampPage("7", 0)).toBe(1);
  });

  it("uses the first value of a repeated param", () => {
    expect(clampPage(["2", "4"], 5)).toBe(2);
  });
});
