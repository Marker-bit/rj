import { endOfDay, subDays } from "date-fns";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { recordReadingProgress } from "@/lib/book-progress-write";
import { submittedPageNumber } from "@/lib/validation/schemas";
import { authed, fail } from "@/lib/api-route";
export const POST = authed<{ bookId: string }>(
  async ({ req, user, params }) => {
    const bookId = params.bookId;
    const parsed = z
      .object({
        pages: submittedPageNumber,
        readAt: z
          .union([z.string(), z.number()])
          .pipe(z.coerce.date())
          .optional(),
      })
      .safeParse(await req.json().catch(() => null));

    if (!parsed.success) {
      return NextResponse.json({ errors: parsed.error }, { status: 400 });
    }

    const result = await recordReadingProgress({
      bookId,
      userId: user.id,
      pagesRead: parsed.data.pages,
      readAt: parsed.data.readAt
        ? parsed.data.readAt
        : endOfDay(subDays(new Date(), 1)),
    });
    if (result.kind === "not-found") {
      return new NextResponse("Not Found", { status: 404 });
    }
    if (result.kind === "out-of-range") {
      return fail("Page exceeds book page count", 400);
    }
    return NextResponse.json(result.event, { status: 201 });
  },
);
