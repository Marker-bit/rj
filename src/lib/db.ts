import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

export function parseSchemaFromConnectionString(
  connectionString: string,
): string | undefined {
  if (!connectionString) {
    return undefined;
  }
  try {
    const schemas = new URL(connectionString).searchParams.getAll("schema");
    if (schemas.length === 0) {
      return undefined;
    }
    return schemas[schemas.length - 1] || "public";
  } catch {
    return undefined;
  }
}

/**
 * Escapes backslashes and all C `isspace()` characters (` `, `\t`, `\n`, `\r`,
 * `\f`, `\v`) so PostgreSQL's `pg_split_opts()` preserves the option argument
 * as a single token.
 */
function escapePgOptionValue(value: string): string {
  return value.replace(/[\\ \t\n\r\f\v]/g, "\\$&");
}

function isPgSpace(char: string): boolean {
  return (
    char === " " ||
    char === "\t" ||
    char === "\n" ||
    char === "\r" ||
    char === "\f" ||
    char === "\v"
  );
}

/**
 * Tokenizes a PostgreSQL `options` string using the same rules as PostgreSQL's
 * `pg_split_opts()` and returns the start offset of the first `--` end-of-options
 * marker, if any.
 */
function findEndOfOptionsOffset(options: string): number | null {
  let i = 0;
  let prevToken: string | null = null;
  while (i < options.length) {
    while (i < options.length && isPgSpace(options[i])) {
      i += 1;
    }
    if (i >= options.length) {
      break;
    }
    const start = i;
    let token = "";
    while (i < options.length && !isPgSpace(options[i])) {
      if (options[i] === "\\") {
        i += 1;
        if (i >= options.length) {
          break;
        }
      }
      token += options[i];
      i += 1;
    }
    if (token === "--" && prevToken !== "-c") {
      return start;
    }
    prevToken = token;
  }
  return null;
}

/**
 * PostgreSQL's `pg_split_opts()` ignores a dangling lone trailing backslash at
 * end-of-string, whereas an appended space would turn that backslash into an
 * escaped space and corrupt the following `-c` option. Strip an odd trailing
 * backslash before concatenating another option.
 */
function stripIgnoredTrailingBackslash(options: string): string {
  let trailingBackslashes = 0;
  for (let i = options.length - 1; i >= 0 && options[i] === "\\"; i -= 1) {
    trailingBackslashes += 1;
  }
  return trailingBackslashes % 2 === 1 ? options.slice(0, -1) : options;
}

function appendPgOption(
  existingOptions: string | undefined,
  option: string,
): string {
  if (!existingOptions) {
    return option;
  }
  const endOfOptionsOffset = findEndOfOptionsOffset(existingOptions);
  if (endOfOptionsOffset !== null) {
    const before = existingOptions.slice(0, endOfOptionsOffset);
    const after = existingOptions.slice(endOfOptionsOffset);
    const separator =
      before.length > 0 && !isPgSpace(before[before.length - 1]) ? " " : "";
    return `${before}${separator}${option} ${after}`;
  }
  const sanitizedExisting = stripIgnoredTrailingBackslash(existingOptions);
  return sanitizedExisting ? `${sanitizedExisting} ${option}` : option;
}

export function buildPrismaPgConfig(connectionString: string): {
  poolConfig: {
    connectionString: string;
    connectionTimeoutMillis: number;
    options?: string;
  };
  adapterOptions?: { schema: string };
} {
  const schema = parseSchemaFromConnectionString(connectionString);
  const poolConfig: {
    connectionString: string;
    connectionTimeoutMillis: number;
    options?: string;
  } = {
    connectionString,
    // Prisma 7 delegates pooling to `pg`, which has no connect timeout by
    // default. Match Prisma 6's 5-second bound so stalled handshakes fail
    // instead of queueing requests indefinitely.
    connectionTimeoutMillis: 5_000,
  };

  if (schema) {
    const quotedSchema = `"${schema.replaceAll('"', '""')}"`;
    const searchPathOption = `-c search_path=${escapePgOptionValue(quotedSchema)}`;
    let existingOptions: string | undefined;
    try {
      const parsedUrl = new URL(connectionString);
      // Match `pg-connection-string` (last repeated `options` wins) and
      // `pg/lib/connection-parameters` (falls back to `PGOPTIONS` when unset
      // or empty), without trimming so trailing escaped whitespace is preserved.
      const urlOptions = parsedUrl.searchParams.getAll("options");
      const lastUrlOption =
        urlOptions.length > 0 ? urlOptions[urlOptions.length - 1] : undefined;
      existingOptions = lastUrlOption || process.env.PGOPTIONS || undefined;
      // Remove `options` from the URL so `pg-connection-string` does not
      // override `poolConfig.options` with the raw URL parameter, and normalize
      // repeated `schema` parameters to the single effective schema.
      parsedUrl.searchParams.delete("options");
      parsedUrl.searchParams.set("schema", schema);
      poolConfig.connectionString = parsedUrl.toString();
    } catch {
      existingOptions = process.env.PGOPTIONS || undefined;
    }

    poolConfig.options = appendPgOption(existingOptions, searchPathOption);
  }

  return schema ? { poolConfig, adapterOptions: { schema } } : { poolConfig };
}

const createPrismaClient = () => {
  const { poolConfig, adapterOptions } = buildPrismaPgConfig(
    process.env.DB_PRISMA_URL ?? "",
  );
  return new PrismaClient({
    adapter: new PrismaPg(poolConfig, adapterOptions),
  });
};

declare global {
  var prisma: ReturnType<typeof createPrismaClient> | undefined;
}

export const db = globalThis.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalThis.prisma = db;
}
