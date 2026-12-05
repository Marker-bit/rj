import { describe, expect, it } from "vitest";
import { buildPrismaPgConfig, parseSchemaFromConnectionString } from "./db";

describe("buildPrismaPgConfig", () => {
  it("configures both adapter schema and pg search_path for custom schemas", () => {
    const url = "postgresql://user:pass@localhost:5432/rj?schema=review_fresh";
    const { poolConfig, adapterOptions } = buildPrismaPgConfig(url);

    expect(adapterOptions).toEqual({ schema: "review_fresh" });
    expect(poolConfig.options).toBe('-c search_path="review_fresh"');
    expect(poolConfig.connectionTimeoutMillis).toBe(5_000);
  });

  it("preserves existing connection options when appending search_path", () => {
    const url =
      "postgresql://user:pass@localhost:5432/rj?schema=custom_app&options=endpoint%3Dep-123";
    const { poolConfig, adapterOptions } = buildPrismaPgConfig(url);

    expect(adapterOptions).toEqual({ schema: "custom_app" });
    expect(poolConfig.options).toBe(
      'endpoint=ep-123 -c search_path="custom_app"',
    );
  });

  it("passes public schema to adapter without overriding default pg options", () => {
    const url = "postgresql://user:pass@localhost:5432/rj?schema=public";
    const { poolConfig, adapterOptions } = buildPrismaPgConfig(url);

    expect(adapterOptions).toEqual({ schema: "public" });
    expect(poolConfig.options).toBeUndefined();
  });

  it("handles missing or invalid URLs safely", () => {
    expect(parseSchemaFromConnectionString("")).toBeUndefined();
    expect(parseSchemaFromConnectionString("not-a-url")).toBeUndefined();
    expect(buildPrismaPgConfig("").adapterOptions).toBeUndefined();
  });
});
