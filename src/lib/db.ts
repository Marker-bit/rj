import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

export function parseSchemaFromConnectionString(
  connectionString: string,
): string | undefined {
  if (!connectionString) {
    return undefined;
  }
  try {
    const schema = new URL(connectionString).searchParams.get("schema");
    return schema || undefined;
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
      // override `poolConfig.options` with the raw URL parameter.
      parsedUrl.searchParams.delete("options");
      poolConfig.connectionString = parsedUrl.toString();
    } catch {
      existingOptions = process.env.PGOPTIONS || undefined;
    }

    const sanitizedExisting = existingOptions
      ? stripIgnoredTrailingBackslash(existingOptions)
      : undefined;
    poolConfig.options = sanitizedExisting
      ? `${sanitizedExisting} ${searchPathOption}`
      : searchPathOption;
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
