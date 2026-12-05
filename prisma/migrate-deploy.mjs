import "dotenv/config";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "pg";

const BASELINE_ADVISORY_LOCK_ID = 729301841;

export function computeBaselineMigrations(state) {
  if (state.hasMigrationsTable || !state.hasUserTable) {
    return [];
  }

  const applied = ["20260630000000_baseline"];
  if (state.hasBookStatus && !state.hasBookIsHidden) {
    applied.push("20260630120000_book_status");
  }
  if (state.hasCollectionIcon && state.hasCollectionColor) {
    applied.push("20261123140000_collection_appearance");
  }
  if (state.hasBlockedUsersTable && !state.hasUserGroupId) {
    applied.push("20261205075000_group_blocked_users_many_to_many");
  }
  return applied;
}

function getPrismaBinary() {
  const localBin = path.resolve(
    process.cwd(),
    "node_modules/.bin",
    process.platform === "win32" ? "prisma.cmd" : "prisma",
  );
  return existsSync(localBin) ? localBin : "prisma";
}

function runPrisma(args) {
  execFileSync(getPrismaBinary(), args, {
    stdio: "inherit",
    env: process.env,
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
  return result.rows[0];
}

export async function migrateDeploy() {
  const databaseUrl = process.env.DB_PRISMA_URL;
  if (!databaseUrl) {
    throw new Error("DB_PRISMA_URL is required to run database migrations");
  }

  const schema = new URL(databaseUrl).searchParams.get("schema") || "public";
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();

  try {
    await client.query("SELECT pg_advisory_lock($1)", [
      BASELINE_ADVISORY_LOCK_ID,
    ]);
    try {
      const state = await inspectSchemaState(client, schema);
      const toBaseline = computeBaselineMigrations(state);
      for (const migrationName of toBaseline) {
        runPrisma(["migrate", "resolve", "--applied", migrationName]);
      }
    } finally {
      await client.query("SELECT pg_advisory_unlock($1)", [
        BASELINE_ADVISORY_LOCK_ID,
      ]);
    }
  } finally {
    await client.end();
  }

  runPrisma(["migrate", "deploy"]);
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
