import { verify } from "@node-rs/argon2";
import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { lucia } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  checkClientRateLimit,
  checkRateLimit,
  clearRateLimit,
  getClientIp,
  isClientRateLimited,
  isRateLimited,
} from "@/lib/rate-limit";
import { validateRequest } from "@/lib/server-validate-request";
import { fail } from "@/lib/api-route";

const LOGIN_CLIENT_POLICY = {
  perIp: { limit: 20, windowMs: 15 * 60 * 1000 },
  unidentified: { limit: 200, windowMs: 15 * 60 * 1000 },
};
const LOGIN_IP_ACCOUNT_LIMIT = { limit: 5, windowMs: 15 * 60 * 1000 };
const LOGIN_ACCOUNT_LIMIT = { limit: 15, windowMs: 15 * 60 * 1000 };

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
  const hasUsername = typeof username === "string" && username.length > 0;
  const accountKey = hasUsername ? username : "unknown";
  const ipAccountKey = ip !== null ? `login:${ip}:${accountKey}` : null;
  const accountBucketKey = `login:account:${accountKey}`;

  if (!isClientRateLimited("login", ip, LOGIN_CLIENT_POLICY).ok) {
    return fail("Слишком много попыток", 429);
  }
  if (
    ipAccountKey !== null &&
    !isRateLimited(ipAccountKey, LOGIN_IP_ACCOUNT_LIMIT).ok
  ) {
    return fail("Слишком много попыток", 429);
  }
  if (hasUsername && !isRateLimited(accountBucketKey, LOGIN_ACCOUNT_LIMIT).ok) {
    return fail("Слишком много попыток", 429);
  }

  const recordFailure = () => {
    checkClientRateLimit("login", ip, LOGIN_CLIENT_POLICY);
    if (ipAccountKey !== null) {
      checkRateLimit(ipAccountKey, LOGIN_IP_ACCOUNT_LIMIT);
    }
    if (hasUsername) {
      checkRateLimit(accountBucketKey, LOGIN_ACCOUNT_LIMIT);
    }
  };

  if (
    typeof username !== "string" ||
    typeof password !== "string" ||
    password.length > 256
  ) {
    recordFailure();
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
      if (ipAccountKey !== null) {
        clearRateLimit(ipAccountKey);
      }
      clearRateLimit(accountBucketKey);
      const session = await lucia.createSession(user.id, {});
      const sessionCookie = lucia.createSessionCookie(session.id);
      (await cookies()).set(
        sessionCookie.name,
        sessionCookie.value,
        sessionCookie.attributes,
      );

      return NextResponse.json({ id: user.id }, { status: 200 });
    } else {
      recordFailure();
      return fail("Неправильный логин или пароль", 400);
    }
  }

  recordFailure();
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
