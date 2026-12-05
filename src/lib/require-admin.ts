import type { User } from "lucia";
import { redirect } from "next/navigation";
import { requireUser } from "./require-user";
import { validateRequest } from "./server-validate-request";

export async function requireAdmin(): Promise<User> {
  const { user } = await validateRequest();
  if (!user || !user.admin) {
    throw new Error("Unauthorized");
  }
  return user;
}

export async function requireAdminPage(): Promise<User> {
  const user = await requireUser();
  if (!user.admin) {
    redirect("/home");
  }
  return user;
}
