import { afterEach, describe, expect, it } from "vitest";
import { buildPrismaPgConfig, parseSchemaFromConnectionString } from "./db";

afterEach(() => {
  delete process.env.PGOPTIONS;
});

describe("buildPrismaPgConfig", () => {
  it("configures both adapter schema and pg search_path for custom schemas", () => {
    const url = "postgresql://user:pass@localhost:5432/rj?schema=review_fresh";
    const { poolConfig, adapterOptions } = buildPrismaPgConfig(url);

    expect(adapterOptions).toEqual({ schema: "review_fresh" });
    expect(poolConfig.options).toBe('-c search_path="review_fresh"');
    expect(poolConfig.connectionTimeoutMillis).toBe(5_000);
  });

  it("strips URL options so pg does not discard the appended search_path", () => {
    const url =
      "postgresql://user:pass@localhost:5432/rj?schema=custom_app&options=-c%20statement_timeout%3D5000";
    const { poolConfig, adapterOptions } = buildPrismaPgConfig(url);

    expect(adapterOptions).toEqual({ schema: "custom_app" });
    expect(
      new URL(poolConfig.connectionString).searchParams.get("options"),
    ).toBeNull();
    expect(poolConfig.options).toBe(
      '-c statement_timeout=5000 -c search_path="custom_app"',
    );
  });

  it("preserves trailing escaped whitespace, repeated options precedence, and PGOPTIONS", () => {
    const escapedSpaceUrl =
      "postgresql://user:pass@localhost:5432/rj?schema=public&options=-c%20application_name%3Dapp%5C%20";
    expect(buildPrismaPgConfig(escapedSpaceUrl).poolConfig.options).toBe(
      '-c application_name=app\\  -c search_path="public"',
    );

    const repeatedOptionsUrl =
      "postgresql://user:pass@localhost:5432/rj?schema=review_app&options=-c%20statement_timeout%3D3000&options=-c%20statement_timeout%3D6000";
    expect(buildPrismaPgConfig(repeatedOptionsUrl).poolConfig.options).toBe(
      '-c statement_timeout=6000 -c search_path="review_app"',
    );

    process.env.PGOPTIONS = "-c statement_timeout=4000";
    const pgOptionsUrl =
      "postgresql://user:pass@localhost:5432/rj?schema=review_app";
    expect(buildPrismaPgConfig(pgOptionsUrl).poolConfig.options).toBe(
      '-c statement_timeout=4000 -c search_path="review_app"',
    );
  });

  it("handles lone trailing backslashes and all whitespace characters in schema names", () => {
    const loneBackslashUrl =
      "postgresql://user:pass@localhost:5432/rj?schema=public&options=-c%20application_name%3Dfoo%5C";
    expect(buildPrismaPgConfig(loneBackslashUrl).poolConfig.options).toBe(
      '-c application_name=foo -c search_path="public"',
    );

    const evenBackslashesUrl =
      "postgresql://user:pass@localhost:5432/rj?schema=public&options=-c%20application_name%3Dfoo%5C%5C";
    expect(buildPrismaPgConfig(evenBackslashesUrl).poolConfig.options).toBe(
      '-c application_name=foo\\\\ -c search_path="public"',
    );

    const tabSchemaUrl =
      "postgresql://user:pass@localhost:5432/rj?schema=review%09app";
    const tabConfig = buildPrismaPgConfig(tabSchemaUrl);
    expect(tabConfig.adapterOptions).toEqual({ schema: "review\tapp" });
    expect(tabConfig.poolConfig.options).toBe('-c search_path="review\\\tapp"');
  });

  it("normalizes repeated schema params to the last value and inserts search_path before --", () => {
    const repeatedSchemaUrl =
      "postgresql://user:pass@localhost:5432/rj?schema=review_first&schema=review_second";
    const repeatedConfig = buildPrismaPgConfig(repeatedSchemaUrl);
    expect(repeatedConfig.adapterOptions).toEqual({ schema: "review_second" });
    expect(repeatedConfig.poolConfig.options).toBe(
      '-c search_path="review_second"',
    );
    expect(
      new URL(repeatedConfig.poolConfig.connectionString).searchParams.getAll(
        "schema",
      ),
    ).toEqual(["review_second"]);

    const endOfOptionsUrl =
      "postgresql://user:pass@localhost:5432/rj?schema=public&options=-c%20application_name%3Dreview%20--";
    expect(buildPrismaPgConfig(endOfOptionsUrl).poolConfig.options).toBe(
      '-c application_name=review -c search_path="public" --',
    );

    const leadingMarkerUrl =
      "postgresql://user:pass@localhost:5432/rj?schema=review_app&options=--";
    expect(buildPrismaPgConfig(leadingMarkerUrl).poolConfig.options).toBe(
      '-c search_path="review_app" --',
    );
  });

  it("enforces explicit schema=public even when URL options set another search_path", () => {
    const url =
      "postgresql://user:pass@localhost:5432/rj?schema=public&options=-c%20search_path%3Dother_schema";
    const { poolConfig, adapterOptions } = buildPrismaPgConfig(url);

    expect(adapterOptions).toEqual({ schema: "public" });
    expect(
      new URL(poolConfig.connectionString).searchParams.get("options"),
    ).toBeNull();
    expect(poolConfig.options).toBe(
      '-c search_path=other_schema -c search_path="public"',
    );
  });

  it("handles missing or invalid URLs safely", () => {
    expect(parseSchemaFromConnectionString("")).toBeUndefined();
    expect(parseSchemaFromConnectionString("not-a-url")).toBeUndefined();
    expect(buildPrismaPgConfig("").adapterOptions).toBeUndefined();
  });
});
