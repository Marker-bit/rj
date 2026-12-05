import { describe, expect, it } from "vitest";
import { computeBaselineMigrations } from "../../prisma/migrate-deploy.mjs";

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
      }),
    ).toEqual([]);
  });

  it("skips baselining when _prisma_migrations already exists", () => {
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
      }),
    ).toEqual([
      "20260630000000_baseline",
      "20260630120000_book_status",
      "20261123140000_collection_appearance",
      "20261205075000_group_blocked_users_many_to_many",
    ]);
  });
});
