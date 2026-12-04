import { verify } from "@node-rs/argon2";
import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { lucia } from "@/lib/auth";
import { db } from "@/lib/db";
import { checkRateLimit, clearRateLimit, getClientIp } from "@/lib/rate-limit";
import { validateRequest } from "@/lib/server-validate-request";
import { fail } from "@/lib/api-route";

export async function POST(request: NextRequest) {
  let data: unknown;
  try {
    data = await request.json();
  } catch {
    return fail("Некорректный запрос", 400);
  }
  const username =
    typeof data === "object" && data !== null && "username" in data
      ? data.username
      : undefined;
  const password =
    typeof data === "object" && data !== null && "password" in data
      ? data.password
      : undefined;

  const ip = getClientIp(request.headers);
  const ipOnlyRateLimit = checkRateLimit(`login:ip:${ip}`, {
    limit: 20,
    windowMs: 15 * 60 * 1000,
  });
  if (!ipOnlyRateLimit.ok) {
    return fail("Слишком много попыток", 429);
  }

  const accountKey =
    typeof username === "string" && username.length > 0 ? username : "unknown";
  const ipAccountKey = `login:${ip}:${accountKey}`;
  const ipRateLimit = checkRateLimit(ipAccountKey, {
    limit: 5,
    windowMs: 15 * 60 * 1000,
  });
  if (!ipRateLimit.ok) {
    return fail("Слишком много попыток", 429);
  }

  const accountBucketKey = `login:account:${accountKey}`;
  const accountRateLimit =
    typeof username === "string" && username.length > 0
      ? checkRateLimit(accountBucketKey, {
          limit: 15,
          windowMs: 15 * 60 * 1000,
        })
      : { ok: true, retryAfterMs: 0 };
  if (!accountRateLimit.ok) {
    return fail("Слишком много попыток", 429);
  }

  if (
    typeof username !== "string" ||
    typeof password !== "string" ||
    password.length > 256
  ) {
    return fail("Неправильный логин или пароль", 400);
  }

  const user = await db.user.findFirst({
    where: {
      username: username,
    },
  });
  if (user) {
    const validPassword = await verify(user.hashedPassword, password);

    if (validPassword) {
      clearRateLimit(ipAccountKey);
      const session = await lucia.createSession(user.id, {});
      const sessionCookie = lucia.createSessionCookie(session.id);
      (await cookies()).set(
        sessionCookie.name,
        sessionCookie.value,
        sessionCookie.attributes,
      );

      return NextResponse.json({ id: user.id }, { status: 200 });
    } else {
      return fail("Неправильный логин или пароль", 400);
    }
  }

  return fail("Неправильный логин или пароль", 400);
}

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
