import type { User } from "lucia";
import { type NextRequest, NextResponse } from "next/server";
import { validateRequest } from "@/lib/server-validate-request";

/** Route handler that answers 401 unless a user is signed in. */
export function authed<
  P extends Record<string, string> = Record<string, never>,
>(
  handler: (ctx: {
    req: NextRequest;
    user: User;
    params: P;
  }) => Promise<Response> | Response,
) {
  return async (req: NextRequest, props: { params: Promise<P> }) => {
    const { user } = await validateRequest();
    if (!user) return new NextResponse("Unauthorized", { status: 401 });
    return handler({ req, user, params: await props.params });
  };
}

/** JSON error response in the `{ error }` shape `apiFetch` reads. */
export const fail = (error: string, status: number) =>
  NextResponse.json({ error }, { status });
