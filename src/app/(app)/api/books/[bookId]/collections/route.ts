import { type NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { validateRequest } from "@/lib/server-validate-request";

export async function PATCH(
  req: NextRequest,
  props: { params: Promise<{ bookId: string }> },
) {
  const params = await props.params;
  const bookId = params.bookId;
  const { user } = await validateRequest();
  if (!user) {
    return new NextResponse("Not Authorized", {
      status: 401,
    });
  }
  const collections: string[] = await req.json();
  const ownedCount = await db.collection.count({
    where: { id: { in: collections }, userId: user.id },
  });
  if (ownedCount !== new Set(collections).size) {
    return NextResponse.json(
      { error: "Коллекция не найдена" },
      { status: 404 },
    );
  }
  const updateBook = await db.book.update({
    where: {
      id: bookId,
      userId: user.id,
    },
    data: {
      collections: {
        set: collections.map((id: string) => ({ id })),
      },
    },
  });
  // const updateBook = await db.book.update({
  //   where: {
  //     id: bookId,
  //     userId: user.id,
  //   },
  //   data: {
  //     ...data,
  //     userId: user.id,
  //   },
  // });
  return NextResponse.json(updateBook, {
    status: 200,
  });
}
