import { SharePeople } from "@/generated/prisma/enums";
import { type NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { validateRequest } from "@/lib/server-validate-request";
import { publicUserSelect } from "@/lib/user-select";

export async function GET(
  _req: NextRequest,
  props: { params: Promise<{ username: string }> },
) {
  const params = await props.params;
  const { user: currentUser } = await validateRequest();

  const snapshot = await db.$transaction(
    async (tx) => {
      const user = await tx.user.findUnique({
        where: {
          username: params.username,
        },
        select: {
          ...publicUserSelect,
          shareSubscriptions: true,
          shareFollowers: true,
          shareStats: true,
          follower: {
            select: {
              second: { select: publicUserSelect },
            },
          },
          following: {
            select: {
              first: { select: publicUserSelect },
            },
          },
        },
      });

      if (!user) {
        return null;
      }

      if (!currentUser) {
        return {
          user,
          isSelf: false,
          subscriptionToViewer: null,
          viewerSubscription: null,
        };
      }

      const isSelf = currentUser.id === user.id;
      const [subscriptionToViewer, viewerSubscription] = isSelf
        ? [null, null]
        : await Promise.all([
            tx.follow.findFirst({
              where: {
                firstId: user.id,
                secondId: currentUser.id,
              },
              select: { id: true },
            }),
            tx.follow.findFirst({
              where: {
                firstId: currentUser.id,
                secondId: user.id,
              },
              select: { id: true },
            }),
          ]);

      return { user, isSelf, subscriptionToViewer, viewerSubscription };
    },
    { isolationLevel: "RepeatableRead" },
  );

  if (!snapshot) {
    return new NextResponse("Not Found", { status: 404 });
  }

  const { user, isSelf, subscriptionToViewer, viewerSubscription } = snapshot;

  if (!currentUser) {
    return NextResponse.json({
      id: user.id,
      username: user.username,
      firstName: user.firstName,
      lastName: user.lastName,
      avatarUrl: user.avatarUrl,
      verified: user.verified,
      following: false,
    });
  }

  const canSee = (setting: SharePeople) =>
    isSelf ||
    setting === SharePeople.ALL ||
    (setting === SharePeople.SUBS && subscriptionToViewer !== null);

  return NextResponse.json({
    username: user.username,
    firstName: user.firstName,
    lastName: user.lastName,
    id: user.id,
    subscriptions: canSee(user.shareSubscriptions) ? user.follower : null,
    subscribers: canSee(user.shareFollowers) ? user.following : null,
    following: !!viewerSubscription,
    avatarUrl: user.avatarUrl,
  });
}
