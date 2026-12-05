import { describe, expect, it } from "vitest";
import {
  computeBaselineMigrations,
  resolveMigrationDatabaseTarget,
} from "../../prisma/migrate-deploy.mjs";

describe("computeBaselineMigrations", () => {
  it("skips baselining for a fresh empty database", () => {
    expect(
      computeBaselineMigrations({
        hasMigrationsTable: false,
        hasUserTable: false,
        hasBlockedUsersTable: false,
        hasBookStatus: false,
        hasBookIsHidden: false,
        hasCollectionIcon: false,
        hasCollectionColor: false,
        hasUserGroupId: false,
        appliedMigrations: [],
        hasFailedMigration: false,
      }),
    ).toEqual([]);
  });

  it("skips baselining when prior migrations are already recorded", () => {
    expect(
      computeBaselineMigrations({
        hasMigrationsTable: true,
        hasUserTable: true,
        hasBlockedUsersTable: false,
        hasBookStatus: true,
        hasBookIsHidden: false,
        hasCollectionIcon: true,
        hasCollectionColor: true,
        hasUserGroupId: true,
        appliedMigrations: [
          "20260630000000_baseline",
          "20260630120000_book_status",
          "20261123140000_collection_appearance",
        ],
        hasFailedMigration: false,
      }),
    ).toEqual([]);
  });

  it("resumes interrupted baselining when only earlier migrations were recorded", () => {
    expect(
      computeBaselineMigrations({
        hasMigrationsTable: true,
        hasUserTable: true,
        hasBlockedUsersTable: false,
        hasBookStatus: true,
        hasBookIsHidden: false,
        hasCollectionIcon: true,
        hasCollectionColor: true,
        hasUserGroupId: true,
        appliedMigrations: ["20260630000000_baseline"],
        hasFailedMigration: false,
      }),
    ).toEqual([
      "20260630120000_book_status",
      "20261123140000_collection_appearance",
    ]);
  });

  it("does not mask failed migrations when _prisma_migrations has an unfinished entry", () => {
    expect(
      computeBaselineMigrations({
        hasMigrationsTable: true,
        hasUserTable: true,
        hasBlockedUsersTable: false,
        hasBookStatus: true,
        hasBookIsHidden: false,
        hasCollectionIcon: true,
        hasCollectionColor: true,
        hasUserGroupId: true,
        appliedMigrations: ["20260630000000_baseline"],
        hasFailedMigration: true,
      }),
    ).toEqual([]);
  });

  it("baselines pre-ban-backfill migrations for an existing db-push database so the backfill migration runs", () => {
    expect(
      computeBaselineMigrations({
        hasMigrationsTable: false,
        hasUserTable: true,
        hasBlockedUsersTable: false,
        hasBookStatus: true,
        hasBookIsHidden: false,
        hasCollectionIcon: true,
        hasCollectionColor: true,
        hasUserGroupId: true,
        appliedMigrations: [],
        hasFailedMigration: false,
      }),
    ).toEqual([
      "20260630000000_baseline",
      "20260630120000_book_status",
      "20261123140000_collection_appearance",
    ]);
  });

  it("leaves earlier unapplied migrations pending on older db-push databases", () => {
    expect(
      computeBaselineMigrations({
        hasMigrationsTable: false,
        hasUserTable: true,
        hasBlockedUsersTable: false,
        hasBookStatus: false,
        hasBookIsHidden: true,
        hasCollectionIcon: false,
        hasCollectionColor: false,
        hasUserGroupId: true,
        appliedMigrations: [],
        hasFailedMigration: false,
      }),
    ).toEqual(["20260630000000_baseline"]);
  });

  it("marks all migrations applied when a db-push database already has _GroupBlockedUsers and dropped User.groupId", () => {
    expect(
      computeBaselineMigrations({
        hasMigrationsTable: false,
        hasUserTable: true,
        hasBlockedUsersTable: true,
        hasBookStatus: true,
        hasBookIsHidden: false,
        hasCollectionIcon: true,
        hasCollectionColor: true,
        hasUserGroupId: false,
        appliedMigrations: [],
        hasFailedMigration: false,
      }),
    ).toEqual([
      "20260630000000_baseline",
      "20260630120000_book_status",
      "20261123140000_collection_appearance",
      "20261205075000_group_blocked_users_many_to_many",
    ]);
  });
});

describe("resolveMigrationDatabaseTarget", () => {
  it("normalizes repeated schema parameters to the last value matching Prisma", () => {
    const resolved = resolveMigrationDatabaseTarget(
      "postgresql://user:pass@localhost:5432/rj?schema=review_first&schema=review_second",
    );
    expect(resolved.schema).toBe("review_second");
    expect(
      new URL(resolved.normalizedDatabaseUrl).searchParams.getAll("schema"),
    ).toEqual(["review_second"]);
  });

  it("defaults to public when schema is omitted or empty", () => {
    expect(
      resolveMigrationDatabaseTarget("postgresql://user:pass@localhost:5432/rj")
        .schema,
    ).toBe("public");
    expect(
      resolveMigrationDatabaseTarget(
        "postgresql://user:pass@localhost:5432/rj?schema=review_first&schema=",
      ).schema,
    ).toBe("public");
  });
});
