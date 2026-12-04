import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed } from "@/lib/api-route";
import { ownUserSelect } from "@/lib/user-select";

export const GET = authed(async ({ user }) => {
  const userData = await db.user.findUnique({
    where: {
      id: user.id,
    },
    select: {
      ...ownUserSelect,
      follower: true,
      following: true,
    },
  });
  return NextResponse.json(userData);
});
