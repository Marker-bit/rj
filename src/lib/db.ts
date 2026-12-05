import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

export function parseSchemaFromConnectionString(
  connectionString: string,
): string | undefined {
  if (!connectionString) {
    return undefined;
  }
  try {
    const schema = new URL(connectionString).searchParams.get("schema")?.trim();
    return schema || undefined;
  } catch {
    return undefined;
  }
}

function escapeLibpqOptionValue(value: string): string {
  return value.replaceAll("\\", "\\\\").replaceAll(" ", "\\ ");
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
    const searchPathOption = `-c search_path=${escapeLibpqOptionValue(quotedSchema)}`;
    try {
      const parsedUrl = new URL(connectionString);
      // Match `pg-connection-string` (last repeated `options` wins) and
      // `pg/lib/connection-parameters` (falls back to `PGOPTIONS` when unset
      // or empty), without trimming so trailing escaped whitespace is preserved.
      const urlOptions = parsedUrl.searchParams.getAll("options");
      const lastUrlOption =
        urlOptions.length > 0 ? urlOptions[urlOptions.length - 1] : undefined;
      const existingOptions =
        lastUrlOption || process.env.PGOPTIONS || undefined;
      // Remove `options` from the URL so `pg-connection-string` does not
      // override `poolConfig.options` with the raw URL parameter.
      parsedUrl.searchParams.delete("options");
      poolConfig.connectionString = parsedUrl.toString();
      poolConfig.options = existingOptions
        ? `${existingOptions} ${searchPathOption}`
        : searchPathOption;
    } catch {
      const existingOptions = process.env.PGOPTIONS || undefined;
      poolConfig.options = existingOptions
        ? `${existingOptions} ${searchPathOption}`
        : searchPathOption;
    }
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
