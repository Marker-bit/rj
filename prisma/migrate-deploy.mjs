import "dotenv/config";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "pg";

const BASELINE_ADVISORY_LOCK_ID = 729301841;

export function computeBaselineMigrations(state) {
  if (!state.hasUserTable || state.hasFailedMigration) {
    return [];
  }

  const applied = new Set(state.appliedMigrations ?? []);
  const toBaseline = [];

  if (!applied.has("20260630000000_baseline")) {
    toBaseline.push("20260630000000_baseline");
  }
  if (
    !applied.has("20260630120000_book_status") &&
    state.hasBookStatus &&
    !state.hasBookIsHidden
  ) {
    toBaseline.push("20260630120000_book_status");
  }
  if (
    !applied.has("20261123140000_collection_appearance") &&
    state.hasCollectionIcon &&
    state.hasCollectionColor
  ) {
    toBaseline.push("20261123140000_collection_appearance");
  }
  if (
    !applied.has("20261205075000_group_blocked_users_many_to_many") &&
    state.hasBlockedUsersTable &&
    !state.hasUserGroupId
  ) {
    toBaseline.push("20261205075000_group_blocked_users_many_to_many");
  }

  return toBaseline;
}

function getPrismaBinary() {
  const localBin = path.resolve(
    process.cwd(),
    "node_modules/.bin",
    process.platform === "win32" ? "prisma.cmd" : "prisma",
  );
  return existsSync(localBin) ? localBin : "prisma";
}

export function resolveMigrationDatabaseTarget(databaseUrl) {
  const parsedUrl = new URL(databaseUrl);
  const schemas = parsedUrl.searchParams.getAll("schema");
  const schema =
    (schemas.length > 0 ? schemas[schemas.length - 1] : "") || "public";
  parsedUrl.searchParams.set("schema", schema);
  return {
    schema,
    normalizedDatabaseUrl: parsedUrl.toString(),
  };
}

function runPrisma(args, databaseUrl) {
  execFileSync(getPrismaBinary(), args, {
    stdio: "inherit",
    env: {
      ...process.env,
      DB_PRISMA_URL: databaseUrl,
      DB_URL_NON_POOLING: databaseUrl,
    },
  });
}

async function inspectSchemaState(client, schema) {
  const result = await client.query(
    `
      SELECT
        to_regclass(format('%I.%I', $1::text, '_prisma_migrations')) IS NOT NULL AS "hasMigrationsTable",
        to_regclass(format('%I.%I', $1::text, 'User')) IS NOT NULL AS "hasUserTable",
        to_regclass(format('%I.%I', $1::text, '_GroupBlockedUsers')) IS NOT NULL AS "hasBlockedUsersTable",
        EXISTS (
          SELECT 1
          FROM information_schema.columns
          WHERE table_schema = $1 AND table_name = 'Book' AND column_name = 'status'
        ) AS "hasBookStatus",
        EXISTS (
          SELECT 1
          FROM information_schema.columns
          WHERE table_schema = $1 AND table_name = 'Book' AND column_name = 'isHidden'
        ) AS "hasBookIsHidden",
        EXISTS (
          SELECT 1
          FROM information_schema.columns
          WHERE table_schema = $1 AND table_name = 'Collection' AND column_name = 'icon'
        ) AS "hasCollectionIcon",
        EXISTS (
          SELECT 1
          FROM information_schema.columns
          WHERE table_schema = $1 AND table_name = 'Collection' AND column_name = 'color'
        ) AS "hasCollectionColor",
        EXISTS (
          SELECT 1
          FROM information_schema.columns
          WHERE table_schema = $1 AND table_name = 'User' AND column_name = 'groupId'
        ) AS "hasUserGroupId"
    `,
    [schema],
  );
  const row = result.rows[0];
  let appliedMigrations = [];
  let hasFailedMigration = false;

  if (row.hasMigrationsTable) {
    const schemaIdent = `"${schema.replaceAll('"', '""')}"`;
    const migrations = await client.query(
      `
        SELECT migration_name, finished_at
        FROM ${schemaIdent}."_prisma_migrations"
        WHERE rolled_back_at IS NULL
      `,
    );
    for (const migration of migrations.rows) {
      if (migration.finished_at === null) {
        hasFailedMigration = true;
      } else {
        appliedMigrations.push(migration.migration_name);
      }
    }
  }

  return {
    ...row,
    appliedMigrations,
    hasFailedMigration,
  };
}

export async function migrateDeploy() {
  const databaseUrl =
    process.env.DB_URL_NON_POOLING || process.env.DB_PRISMA_URL;
  if (!databaseUrl) {
    throw new Error(
      "DB_URL_NON_POOLING or DB_PRISMA_URL is required to run database migrations",
    );
  }

  const { schema, normalizedDatabaseUrl } =
    resolveMigrationDatabaseTarget(databaseUrl);
  const client = new Client({ connectionString: normalizedDatabaseUrl });
  await client.connect();

  try {
    await client.query("SELECT pg_advisory_lock($1)", [
      BASELINE_ADVISORY_LOCK_ID,
    ]);
    try {
      const state = await inspectSchemaState(client, schema);
      const toBaseline = computeBaselineMigrations(state);
      for (const migrationName of toBaseline) {
        runPrisma(
          ["migrate", "resolve", "--applied", migrationName],
          normalizedDatabaseUrl,
        );
      }
      runPrisma(["migrate", "deploy"], normalizedDatabaseUrl);
    } finally {
      await client.query("SELECT pg_advisory_unlock($1)", [
        BASELINE_ADVISORY_LOCK_ID,
      ]);
    }
  } finally {
    await client.end();
  }
}

const isEntrypoint =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  migrateDeploy().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
