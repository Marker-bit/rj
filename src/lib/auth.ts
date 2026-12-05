/* src/lib/utils.ts */

import { PrismaAdapter } from "@lucia-auth/adapter-prisma";
import type { SharePeople } from "@/generated/prisma/enums";
import { generateIdFromEntropySize, Lucia } from "lucia";
import { db } from "./db";

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export function createSessionPayload() {
  return {
    id: generateIdFromEntropySize(25),
    expiresAt: new Date(Date.now() + SESSION_TTL_MS),
  };
}

const adapter = new PrismaAdapter(db.session, db.user);

export const lucia = new Lucia(adapter, {
  sessionCookie: {
    expires: false,
    attributes: {
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
    },
  },
  getUserAttributes: (attributes) => {
    return {
      username: attributes.username,
      firstName: attributes.firstName,
      lastName: attributes.lastName,
      active: attributes.active,
      avatarUrl: attributes.avatarUrl,
      shareSubscriptions: attributes.shareSubscriptions,
      shareFollowers: attributes.shareFollowers,
      shareStats: attributes.shareStats,
      verified: attributes.verified,
      admin: attributes.admin,
      hideActivity: attributes.hideActivity,
      aiEnabled: attributes.aiEnabled,
    };
  },
});

/**
 * Serializes session creation against concurrent password resets/changes by
 * locking the `User` row (`FOR UPDATE`), confirming the verified password hash
 * is still current, and inserting the session inside the same transaction.
 */
export async function createSessionIfPasswordCurrent(
  userId: string,
  verifiedHashedPassword: string,
): Promise<{ id: string } | null> {
  return db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<Array<{ hashedPassword: string }>>`
      SELECT "hashedPassword" FROM "User" WHERE "id" = ${userId} FOR UPDATE
    `;
    if (rows[0]?.hashedPassword !== verifiedHashedPassword) {
      return null;
    }
    const session = createSessionPayload();
    await tx.session.create({
      data: {
        id: session.id,
        userId,
        expiresAt: session.expiresAt,
      },
    });
    return { id: session.id };
  });
}

declare module "lucia" {
  interface Register {
    Lucia: typeof lucia;
    DatabaseUserAttributes: DatabaseUserAttributes;
  }
}

interface DatabaseUserAttributes {
  username: string;
  firstName: string | null;
  lastName: string | null;
  active: boolean;
  avatarUrl: string;
  shareFollowers: SharePeople;
  shareSubscriptions: SharePeople;
  shareStats: SharePeople;
  verified: boolean;
  admin: boolean;
  hideActivity: boolean;
  aiEnabled: boolean;
}
