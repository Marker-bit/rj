import { type NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authed, fail } from "@/lib/api-route";

export const DELETE = authed<{ eventId: string }>(async ({ user, params }) => {
  const event = await db.readEvent.findUnique({
    where: { id: params.eventId },
    select: { book: { select: { userId: true } } },
  });

  if (!event) {
    return fail("Not found", 404);
  }

  if (event.book.userId !== user.id) {
    return fail("Forbidden", 403);
  }

  await db.readEvent.delete({
    where: {
      id: params.eventId,
    },
  });
  return NextResponse.json({ ok: true });
});
