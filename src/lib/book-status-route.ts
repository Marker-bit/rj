import { type NextRequest, NextResponse } from "next/server";
import { BookStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { validateRequest } from "@/lib/server-validate-request";

/**
 * POST handler that toggles one of the user's books between `status` and
 * NONE, responding with `{ [key]: <whether the book now has status> }`.
 */
export function toggleBookStatusRoute(
  status: typeof BookStatus.ARCHIVED | typeof BookStatus.HIDDEN,
  key: string,
) {
  return async function POST(
    _req: NextRequest,
    props: { params: Promise<{ bookId: string }> },
  ) {
    const params = await props.params;
    const { user } = await validateRequest();

    if (!user) {
      return new NextResponse("Not Authorized", { status: 401 });
    }

    const book = await db.book.findUnique({
      where: { id: params.bookId, userId: user.id },
      select: { id: true, status: true },
    });

    if (!book) {
      return new NextResponse("Not Found", { status: 404 });
    }

    await db.book.update({
      where: { id: book.id },
      data: { status: book.status === status ? BookStatus.NONE : status },
    });

    return NextResponse.json({ [key]: book.status !== status });
  };
}
