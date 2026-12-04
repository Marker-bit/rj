import { hash } from "@node-rs/argon2";
import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { createSessionPayload, lucia } from "@/lib/auth";
import { db } from "@/lib/db";
import { checkClientRateLimit, getClientIp } from "@/lib/rate-limit";
import { validateRequest } from "@/lib/server-validate-request";
import { registerSchema } from "@/lib/validation/schemas";
import { fail } from "@/lib/api-route";

export async function POST(request: NextRequest) {
  const { user: currentUser } = await validateRequest();

  if (currentUser) {
    return fail("Вы уже зарегистрированы", 400);
  }
  let data: unknown;
  try {
    data = await request.json();
  } catch {
    return fail("Некорректный запрос", 400);
  }

  const parsed = registerSchema.safeParse(data);
  if (!parsed.success) {
    const message = parsed.error.issues.map((i) => i.message).join(", ");
    return NextResponse.json(
      {
        error: message,
      },
      { status: 400 },
    );
  }

  const ip = getClientIp(request.headers);
  const rateLimit = checkClientRateLimit("register", ip, {
    perIp: { limit: 5, windowMs: 60 * 60 * 1000 },
    unidentified: { limit: 60, windowMs: 60 * 60 * 1000 },
  });
  if (!rateLimit.ok) {
    return fail("Слишком много попыток", 429);
  }

  const { username, password, firstName, lastName } = parsed.data;

  const user = await db.user.findFirst({
    where: {
      username: username,
    },
    select: { id: true },
  });
  if (user) {
    return fail("Пользователь с таким именем уже существует", 400);
  }

  const hashedPassword = await hash(password);
  const initialSession = createSessionPayload();

  let createdUser: { id: string };
  try {
    createdUser = await db.user.create({
      data: {
        username: username,
        hashedPassword,
        active: true,
        firstName: firstName,
        lastName: lastName,
        sessions: {
          create: initialSession,
        },
      },
      select: { id: true },
    });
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

  const sessionCookie = lucia.createSessionCookie(initialSession.id);
  (await cookies()).set(
    sessionCookie.name,
    sessionCookie.value,
    sessionCookie.attributes,
  );
  return NextResponse.json({ id: createdUser.id }, { status: 200 });
}
