import { SharePeople } from "@/generated/prisma/enums";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  validateRequest: vi.fn(),
  userFindUnique: vi.fn(),
  followFindFirst: vi.fn(),
}));

vi.mock("@/lib/server-validate-request", () => ({
  validateRequest: mocks.validateRequest,
}));
vi.mock("@/lib/db", () => ({
  db: {
    user: { findUnique: mocks.userFindUnique },
    follow: { findFirst: mocks.followFindFirst },
  },
}));

import { GET } from "./route";

const targetUser = {
  id: "target",
  username: "alice",
  firstName: "Alice",
  lastName: "Smith",
  avatarUrl: "",
  verified: false,
  shareSubscriptions: SharePeople.SUBS,
  shareFollowers: SharePeople.SUBS,
  shareStats: SharePeople.SUBS,
  follower: [{ second: { id: "u2", username: "bob" } }],
  following: [{ first: { id: "u3", username: "carol" } }],
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.userFindUnique.mockResolvedValue(targetUser);
});

describe("GET /api/profile/[username]", () => {
  it("hides SUBS lists when viewer follows target but target does not follow viewer", async () => {
    mocks.validateRequest.mockResolvedValue({ user: { id: "viewer" } });
    mocks.followFindFirst.mockImplementation(
      ({ where }: { where: { firstId: string; secondId: string } }) =>
        where.firstId === "viewer" && where.secondId === "target"
          ? Promise.resolve({ id: "f1" })
          : Promise.resolve(null),
    );

    const res = await GET({} as never, {
      params: Promise.resolve({ username: "alice" }),
    });
    const body = await res.json();

    expect(body.following).toBe(true);
    expect(body.subscriptions).toBeNull();
    expect(body.subscribers).toBeNull();
  });

  it("shows SUBS lists when target follows viewer", async () => {
    mocks.validateRequest.mockResolvedValue({ user: { id: "viewer" } });
    mocks.followFindFirst.mockImplementation(
      ({ where }: { where: { firstId: string; secondId: string } }) =>
        where.firstId === "target" && where.secondId === "viewer"
          ? Promise.resolve({ id: "f2" })
          : Promise.resolve(null),
    );

    const res = await GET({} as never, {
      params: Promise.resolve({ username: "alice" }),
    });
    const body = await res.json();

    expect(body.following).toBe(false);
    expect(body.subscriptions).toEqual(targetUser.follower);
    expect(body.subscribers).toEqual(targetUser.following);
  });

  it("shows own lists to the profile owner regardless of SUBS/NONE", async () => {
    mocks.validateRequest.mockResolvedValue({ user: { id: "target" } });

    const res = await GET({} as never, {
      params: Promise.resolve({ username: "alice" }),
    });
    const body = await res.json();

    expect(body.subscriptions).toEqual(targetUser.follower);
    expect(body.subscribers).toEqual(targetUser.following);
  });
});
