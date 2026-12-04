import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { lucia } from "@/lib/auth";
import { db } from "@/lib/db";
import { validateRequest } from "@/lib/server-validate-request";
import { authed, fail } from "@/lib/api-route";
import { ownUserSelect } from "@/lib/user-select";
import { settingsPatchSchema } from "@/lib/validation/schemas";

export const PATCH = authed(async ({ req, user }) => {
  const raw = await req.json().catch(() => null);
  const parsed = settingsPatchSchema.safeParse(raw);
  if (!parsed.success) {
    return fail(
      parsed.error.issues[0]?.message ?? "Некорректные данные профиля",
      400,
    );
  }

  const data = parsed.data;

  const existingUser = await db.user.findFirst({
    where: {
      username: data.username,
    },
    select: { id: true },
  });

  if (existingUser && existingUser.id !== user.id) {
    return fail("Пользователь с таким именем уже существует", 400);
  }

  try {
    const updatedUser = await db.user.update({
      where: {
        id: user.id,
      },
      data: {
        firstName: data.firstName,
        ...(data.lastName !== undefined ? { lastName: data.lastName } : {}),
        username: data.username,
        ...(data.shareFollowers !== undefined
          ? { shareFollowers: data.shareFollowers }
          : {}),
        ...(data.shareSubscriptions !== undefined
          ? { shareSubscriptions: data.shareSubscriptions }
          : {}),
        ...(data.shareStats !== undefined
          ? { shareStats: data.shareStats }
          : {}),
        ...(data.avatarUrl !== undefined ? { avatarUrl: data.avatarUrl } : {}),
        active: true,
        ...(data.hideActivity !== undefined
          ? { hideActivity: data.hideActivity }
          : {}),
      },
      select: ownUserSelect,
    });

    return NextResponse.json(updatedUser);
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      return fail("Пользователь с таким именем уже существует", 400);
    }
    throw error;
  }
});

export async function DELETE(_request: NextRequest) {
  const { session } = await validateRequest();
  const sessionCookie = lucia.createBlankSessionCookie();

  if (!session) {
    (await cookies()).set(
      sessionCookie.name,
      sessionCookie.value,
      sessionCookie.attributes,
    );
    return NextResponse.json(
      {
        error: "Unauthorized",
      },
      { status: 401 },
    );
  }

  await lucia.invalidateSession(session.id);

  (await cookies()).set(
    sessionCookie.name,
    sessionCookie.value,
    sessionCookie.attributes,
  );
  return new NextResponse();
}
