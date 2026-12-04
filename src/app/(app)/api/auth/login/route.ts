import { verify } from "@node-rs/argon2";
import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { createSessionIfPasswordCurrent, lucia } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  acquireRateLimitBatch,
  getClientIp,
  getClientRateLimitSpec,
  type RateLimitSpec,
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

  // Atomically reserve capacity across all applicable buckets before any async
  // DB/Argon2 work. Active reservations are protected from eviction and tracked
  // separately from committed failures so concurrent requests cannot erase each
  // other's outcomes.
  const specs: RateLimitSpec[] = [
    getClientRateLimitSpec("login", ip, LOGIN_CLIENT_POLICY),
  ];
  if (ipAccountKey !== null) {
    specs.push({ key: ipAccountKey, ...LOGIN_IP_ACCOUNT_LIMIT });
  }
  if (hasUsername) {
    specs.push({ key: accountBucketKey, ...LOGIN_ACCOUNT_LIMIT });
  }

  const reservation = acquireRateLimitBatch(specs);
  if (!reservation.ok) {
    return fail("Слишком много попыток", 429);
  }

  try {
    if (typeof username !== "string" || typeof password !== "string") {
      reservation.commitFailure();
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
        const session = await createSessionIfPasswordCurrent(
          user.id,
          user.hashedPassword,
        );
        if (!session) {
          reservation.commitFailure();
          return fail("Неправильный логин или пароль", 400);
        }
        const keysToReset = [
          ...(ipAccountKey !== null ? [ipAccountKey] : []),
          ...(hasUsername ? [accountBucketKey] : []),
        ];
        reservation.release(keysToReset);
        const sessionCookie = lucia.createSessionCookie(session.id);
        (await cookies()).set(
          sessionCookie.name,
          sessionCookie.value,
          sessionCookie.attributes,
        );

        return NextResponse.json({ id: user.id }, { status: 200 });
      }
    }

    reservation.commitFailure();
    return fail("Неправильный логин или пароль", 400);
  } finally {
    // Release any still-unsettled reservation if an unexpected exception occurs
    // so pending slots never leak permanently.
    reservation.release();
  }
}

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
