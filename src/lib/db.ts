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
      const existingOptions =
        parsedUrl.searchParams.get("options")?.trim() || undefined;
      // Remove `options` from the URL so `pg-connection-string` does not
      // override `poolConfig.options` with the raw URL parameter.
      parsedUrl.searchParams.delete("options");
      poolConfig.connectionString = parsedUrl.toString();
      poolConfig.options = existingOptions
        ? `${existingOptions} ${searchPathOption}`
        : searchPathOption;
    } catch {
      poolConfig.options = searchPathOption;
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
