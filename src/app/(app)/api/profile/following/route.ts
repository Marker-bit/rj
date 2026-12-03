import { type NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed } from "@/lib/api-route";

export const GET = authed(async ({ user }) => {
  const follows = await db.follow.findMany({
    where: {
      firstId: user.id,
    },
    include: {
      second: {
        select: {
          firstName: true,
          lastName: true,
          username: true,
          id: true,
          avatarUrl: true,
        },
      },
      first: {
        select: {
          firstName: true,
          lastName: true,
          username: true,
          id: true,
          avatarUrl: true,
        },
      },
    },
  });

  return NextResponse.json(follows);
});
