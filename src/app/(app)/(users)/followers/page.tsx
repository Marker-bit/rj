import { FollowListPage } from "@/components/users/follow-list-page";
import { pageMetadata } from "@/lib/page-metadata";

export const dynamic = "force-dynamic";

export const metadata = pageMetadata("Подписчики");

export default function Page() {
  return <FollowListPage kind="followers" />;
}
