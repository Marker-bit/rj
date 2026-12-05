import { GroupMemberRole } from "@/generated/prisma/enums";
import { Crown, Shield } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { GroupsEmpty } from "@/app/(app)/(groups)/groups/groups-empty";
import { db } from "@/lib/db";
import {
  deduplicateGroupMembers,
  isPrivilegedGroupRole,
} from "@/lib/group-stats";
import { pageMetadata } from "@/lib/page-metadata";
import { requireUser } from "@/lib/require-user";
import { declOfNum } from "@/lib/utils";
import { AddGroupButton } from "./add-group-button";

export const dynamic = "force-dynamic";

export const metadata = pageMetadata("Группы");

export default async function Page() {
  const user = await requireUser();
  const rawGroups = await db.$transaction(
    async (tx) =>
      tx.group.findMany({
        where: {
          members: {
            some: {
              userId: user.id,
            },
          },
        },
        include: {
          members: true,
          groupBooks: true,
          inviteLinks: true,
        },
      }),
    { isolationLevel: "RepeatableRead" },
  );

  const groups = rawGroups
    .map((g) => {
      const uniqueMembers = deduplicateGroupMembers(g.members);
      const currentMember = uniqueMembers.find((m) => m.userId === user.id);
      return currentMember ? { ...g, uniqueMembers, currentMember } : null;
    })
    .filter((g): g is NonNullable<typeof g> => g !== null);

  if (groups.length === 1) {
    return redirect(`/groups/${groups[0].id}`);
  }

  return (
    <div className="flex flex-col max-sm:mb-[15vh]">
      <div className="m-2 flex items-center gap-2 text-3xl font-bold">
        <div>Группы чтения</div>
        <div className="ml-auto">
          <AddGroupButton />
        </div>
      </div>
      <div className="m-2 grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3">
        {groups.map((g) => (
          <Link href={`/groups/${g.id}`} key={g.id}>
            <div
              key={g.id}
              className="flex flex-col gap-1 rounded-xl border p-2"
            >
              <div>{g.title}</div>
              <div className="flex gap-1 text-sm text-muted-foreground">
                <div>
                  {g.groupBooks.length}{" "}
                  {declOfNum(g.groupBooks.length, ["книга", "книги", "книг"])}
                </div>
                •
                <div>
                  {g.uniqueMembers.length}{" "}
                  {declOfNum(g.uniqueMembers.length, [
                    "участник",
                    "участника",
                    "участников",
                  ])}
                </div>
                {g.inviteLinks.length > 0 && (
                  <>
                    •
                    <div>
                      {g.inviteLinks.length}{" "}
                      {declOfNum(g.inviteLinks.length, [
                        "ссылка",
                        "ссылки",
                        "ссылок",
                      ])}
                    </div>
                  </>
                )}
                {isPrivilegedGroupRole(g.currentMember.role) && (
                  <>
                    •
                    <div>
                      {g.currentMember.role === GroupMemberRole.MODERATOR ? (
                        <Shield className="size-4" />
                      ) : g.currentMember.role === GroupMemberRole.CREATOR ? (
                        <Crown className="size-4" />
                      ) : null}
                    </div>
                  </>
                )}
              </div>
            </div>
          </Link>
        ))}
      </div>
      {groups.length === 0 && <GroupsEmpty />}
    </div>
  );
}
