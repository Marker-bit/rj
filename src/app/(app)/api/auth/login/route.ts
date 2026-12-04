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
  releaseClientRateLimit,
  releaseRateLimit,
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
  const ipAccountKey =
    ip !== null ? `login:ip-account:${ip}:${accountKey}` : null;
  const accountBucketKey = `login:account:${accountKey}`;

  // Reserve capacity synchronously before any async DB/Argon2 work so
  // concurrent bursts cannot bypass failure limits or fail open under table
  // saturation. Slots are released on valid credentials.
  const clientSlot = checkClientRateLimit("login", ip, LOGIN_CLIENT_POLICY);
  if (!clientSlot.ok) {
    return fail("Слишком много попыток", 429);
  }

  const ipAccountSlot =
    ipAccountKey !== null
      ? checkRateLimit(ipAccountKey, LOGIN_IP_ACCOUNT_LIMIT)
      : null;
  if (ipAccountSlot && !ipAccountSlot.ok) {
    releaseClientRateLimit("login", ip, clientSlot.resetAt);
    return fail("Слишком много попыток", 429);
  }

  const accountSlot = hasUsername
    ? checkRateLimit(accountBucketKey, LOGIN_ACCOUNT_LIMIT)
    : null;
  if (accountSlot && !accountSlot.ok) {
    releaseClientRateLimit("login", ip, clientSlot.resetAt);
    if (ipAccountKey !== null && ipAccountSlot) {
      releaseRateLimit(ipAccountKey, ipAccountSlot.resetAt);
    }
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
      releaseClientRateLimit("login", ip, clientSlot.resetAt);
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
