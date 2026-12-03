import { type NextRequest, NextResponse } from "next/server";
import { getJournalPage, parseJournalPageParams } from "@/lib/journal-page";
import { authed, fail } from "@/lib/api-route";

export const GET = authed(async ({ req, user }) => {
  const parsed = parseJournalPageParams(req.nextUrl.searchParams);
  if (!parsed.success) {
    return fail("Invalid journal page parameters", 400);
  }

  return NextResponse.json(await getJournalPage(user.id, parsed.data));
});
