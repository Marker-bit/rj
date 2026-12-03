import { type NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed } from "@/lib/api-route";

export const GET = authed(async ({ user }) => {
  const userData = await db.user.findUnique({
    where: {
      id: user.id,
    },
    include: {
      follower: true,
      following: true,
    },
  });
  return NextResponse.json(userData);
});
