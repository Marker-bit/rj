"use server";

import { hash } from "@node-rs/argon2";
import { db } from "../db";
import { validateRequest } from "../server-validate-request";
import { adminUserSelect } from "../user-select";

export async function setVerification(userId: string, verified: boolean) {
  const { user: currentUser } = await validateRequest();
  if (!currentUser) {
    throw new Error("Unauthorized");
  }
  if (!currentUser.admin) {
    throw new Error("Unauthorized");
  }
  const user = await db.user.update({
    where: {
      id: userId,
    },
    data: {
      verified,
    },
    select: adminUserSelect,
  });

  return user;
}

export async function setAI(userId: string, enabled: boolean) {
  const { user: currentUser } = await validateRequest();
  if (!currentUser) {
    throw new Error("Unauthorized");
  }
  if (!currentUser.admin) {
    throw new Error("Unauthorized");
  }
  const user = await db.user.update({
    where: {
      id: userId,
    },
    data: {
      aiEnabled: enabled,
    },
    select: adminUserSelect,
  });

  return user;
}

export async function setPassword(userId: string, password: string) {
  const { user: currentUser } = await validateRequest();
  if (!currentUser) {
    throw new Error("Unauthorized");
  }
  if (!currentUser.admin) {
    throw new Error("Unauthorized");
  }
  if (
    typeof password !== "string" ||
    password.length < 8 ||
    password.length > 256
  ) {
    throw new Error("Пароль должен содержать от 8 до 256 символов");
  }
  const hashedPassword = await hash(password);
  const user = await db.$transaction(async (tx) => {
    await tx.$queryRaw`
      SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE
    `;
    const updated = await tx.user.update({
      where: {
        id: userId,
      },
      data: {
        hashedPassword,
      },
      select: adminUserSelect,
    });
    await tx.session.deleteMany({
      where: {
        userId,
      },
    });
    return updated;
  });

  return user;
}
