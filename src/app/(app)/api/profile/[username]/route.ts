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
  const user = await db.user.findUnique({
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
    return new NextResponse("Not Found", { status: 404 });
  }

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

  const isSelf = currentUser.id === user.id;
  const [subscriptionToViewer, viewerSubscription] = isSelf
    ? [null, null]
    : await Promise.all([
        db.follow.findFirst({
          where: {
            firstId: user.id,
            secondId: currentUser.id,
          },
          select: { id: true },
        }),
        db.follow.findFirst({
          where: {
            firstId: currentUser.id,
            secondId: user.id,
          },
          select: { id: true },
        }),
      ]);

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
