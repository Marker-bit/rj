import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { USERNAME_MESSAGE, USERNAME_REGEX } from "@/lib/api-validate";
import { lucia } from "@/lib/auth";
import { db } from "@/lib/db";
import { validateRequest } from "@/lib/server-validate-request";
import { authed, fail } from "@/lib/api-route";
import { isAllowedImageUrl } from "@/lib/image-url";
import { ownUserSelect } from "@/lib/user-select";

export const PATCH = authed(async ({ req, user }) => {
  const d = await req.json();

  if (d.firstName !== null && d.length < 3) {
    return NextResponse.json({
      error: "Длина имени должна быть не менее 3-х символов",
    });
  }

  if (d !== null && d.length < 3) {
    return NextResponse.json({
      error: "Длина фамилии должна быть не менее 3-х символов",
    });
  }

  if (USERNAME_REGEX.test(d.username) === false) {
    return NextResponse.json(
      {
        error: USERNAME_MESSAGE,
      },
      { status: 400 },
    );
  }

  if (
    d.avatarUrl !== undefined &&
    d.avatarUrl !== null &&
    d.avatarUrl !== "" &&
    (typeof d.avatarUrl !== "string" || !isAllowedImageUrl(d.avatarUrl))
  ) {
    return fail("Недопустимый URL аватара", 400);
  }

  const existingUser = await db.user.findFirst({
    where: {
      username: d.username,
    },
  });

  if (existingUser && existingUser.id !== user.id) {
    return fail("Пользователь с таким именем уже существует", 400);
  }
  const updatedUser = await db.user.update({
    where: {
      id: user.id,
    },
    data: {
      firstName: d.firstName,
      lastName: d.lastName,
      username: d.username,
      shareFollowers: d.shareFollowers,
      shareSubscriptions: d.shareSubscriptions,
      shareStats: d.shareStats,
      avatarUrl: d.avatarUrl,
      active: true,
      hideActivity: d.hideActivity,
    },
    select: ownUserSelect,
  });

  return NextResponse.json(updatedUser);
});

export async function DELETE(_request: NextRequest) {
  const { session } = await validateRequest();
  if (!session) {
    return NextResponse.json({
      error: "Unauthorized",
    });
  }

  await lucia.invalidateSession(session.id);

  const sessionCookie = lucia.createBlankSessionCookie();
  (await cookies()).set(
    sessionCookie.name,
    sessionCookie.value,
    sessionCookie.attributes,
  );
  return new NextResponse();
}
