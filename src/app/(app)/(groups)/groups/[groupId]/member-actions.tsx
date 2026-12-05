"use client";

import { z } from "zod";
import { apiFetch } from "@/lib/api-fetch";
import { GroupMemberRole } from "@/generated/prisma/enums";
import {
  BarChart2,
  MoreVertical,
  ShieldMinus,
  ShieldPlus,
  UserX,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { revalidate } from "@/lib/actions/revalidate";

export function MemberActions({
  member,
  groupId,
  role,
}: {
  member: { id: string; role: GroupMemberRole; user: { username: string } };
  groupId: string;
  role: GroupMemberRole;
}) {
  const [loading, setLoading] = useState(false);
  const [kickOpen, setKickOpen] = useState(false);

  const kickMember = async () => {
    if (loading) return;
    setLoading(true);
    try {
      const result = await apiFetch<unknown>(
        `/api/groups/${groupId}/member/${member.id}`,
        {
          method: "DELETE",
          type: "json",
        },
      );
      z.object({ message: z.string().min(1) }).parse(result);
      setKickOpen(false);
      toast.success("Участник исключен");
      void revalidate("groups");
    } catch {
      toast.error("Возникла проблема при исключении участника");
    } finally {
      setLoading(false);
    }
  };

  const changeRole = async (nextRole: GroupMemberRole) => {
    if (loading) return;
    setLoading(true);
    try {
      const result = await apiFetch<unknown>(
        `/api/groups/${groupId}/member/${member.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role: nextRole }),
          type: "json",
        },
      );
      z.object({ message: z.string().min(1) }).parse(result);
      toast.success("Роль участника изменена");
      void revalidate("groups");
    } catch {
      toast.error("Возникла проблема при изменении роли участника");
    } finally {
      setLoading(false);
    }
  };

  const canKick =
    (role === GroupMemberRole.CREATOR &&
      member.role !== GroupMemberRole.CREATOR) ||
    (role === GroupMemberRole.MODERATOR &&
      member.role === GroupMemberRole.MEMBER);
  const canChangeRole =
    role === GroupMemberRole.CREATOR && member.role !== GroupMemberRole.CREATOR;

  return (
    <>
      {canKick && (
        <ConfirmDialog
          open={kickOpen}
          onOpenChange={setKickOpen}
          title="Исключить участника"
          description={`Вы уверены, что хотите исключить участника @${member.user.username}?`}
          confirmLabel="Исключить"
          icon={<UserX className="size-4" />}
          onConfirm={kickMember}
        />
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            disabled={loading}
            aria-label={`Действия участника @${member.user.username}`}
            variant="ghost"
            size="icon"
            className="size-fit p-1"
          >
            <MoreVertical className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <Link href={`/groups/${groupId}/members/${member.id}`}>
            <DropdownMenuItem className="flex items-center gap-2">
              <BarChart2 className="size-4" />
              Статистика
            </DropdownMenuItem>
          </Link>
          {canKick && (
            <DropdownMenuItem
              className="flex items-center gap-2"
              onClick={() => setKickOpen(true)}
            >
              <UserX className="size-4" />
              Исключить
            </DropdownMenuItem>
          )}
          {canChangeRole && member.role === GroupMemberRole.MODERATOR && (
            <DropdownMenuItem
              className="flex items-center gap-2"
              onClick={() => changeRole(GroupMemberRole.MEMBER)}
            >
              <ShieldMinus className="size-4" />
              Понизить
            </DropdownMenuItem>
          )}
          {canChangeRole && member.role === GroupMemberRole.MEMBER && (
            <DropdownMenuItem
              className="flex items-center gap-2"
              onClick={() => changeRole(GroupMemberRole.MODERATOR)}
            >
              <ShieldPlus className="size-4" />
              Повысить
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
