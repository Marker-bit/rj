"use server";

import { revalidatePath } from "next/cache";
import { validateRequest } from "../server-validate-request";

const pagePaths = {
  books: ["/home", "/books", "/journal", "/activity", "/profile"],
  groups: ["/home", "/groups", "/books", "/activity"],
  profile: ["/profile", "/friends", "/followers", "/activity", "/home"],
  support: ["/support", "/admin/support"],
  admin: [
    "/admin",
    "/admin/users",
    "/admin/books",
    "/admin/support",
    "/admin/recommendations",
  ],
  collections: ["/books"],
  recommendations: ["/home", "/books", "/admin/recommendations"],
  settings: ["/profile", "/profile/settings"],
} as const;

const dynamicPagePaths: Partial<Record<keyof typeof pagePaths, string[]>> = {
  books: ["/books/[bookId]"],
  collections: ["/books/tags/[tagId]", "/books/[bookId]"],
  groups: ["/groups/[groupId]"],
  profile: ["/profile/[username]"],
  support: ["/admin/support/[questionId]"],
  admin: ["/admin/users/[userId]", "/admin/support/[questionId]"],
};

type RevalidationScope = keyof typeof pagePaths;

export async function revalidate(scope: RevalidationScope) {
  const { user } = await validateRequest();
  if (!user) return;
  if (typeof scope !== "string" || !Object.hasOwn(pagePaths, scope)) return;
  if (scope === "admin" && !user.admin) return;

  if (scope === "books" || scope === "recommendations") {
    revalidatePath("/", "layout");
  }
  for (const path of pagePaths[scope]) {
    revalidatePath(path);
  }

  for (const path of dynamicPagePaths[scope] ?? []) {
    revalidatePath(path, "page");
  }
}
