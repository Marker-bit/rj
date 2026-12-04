import type { GroupMember } from "@/generated/prisma/client";
import { GroupMemberRole } from "@/generated/prisma/enums";
import { Text } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

export default function ChangedInfo({
  book,
  member,
  currentMember,
  groupBook,
}: {
  book: {
    pages: number;
    description: string | null;
    descriptionChanged?: boolean;
  };
  member: GroupMember;
  currentMember: GroupMember;
  groupBook: {
    pages: number;
    description: string;
  };
}) {
  const pagesUpdated = book.pages !== groupBook.pages;
  const descriptionChanged =
    book.descriptionChanged ?? book.description !== groupBook.description;
  const canSeeDescription =
    currentMember.role !== GroupMemberRole.MEMBER ||
    currentMember.userId === member.userId;
  return (
    <>
      {!descriptionChanged ? null : (
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" size="sm" className="w-fit">
              <Text />
              Описание
            </Button>
          </PopoverTrigger>
          <PopoverContent className="max-w-[400px] p-4">
            {canSeeDescription ? (
              book.description ? (
                book.description
              ) : (
                <p className="text-muted-foreground">Пустое описание</p>
              )
            ) : (
              <p className="text-muted-foreground">
                Вы не можете просмотреть чужое описание
              </p>
            )}
          </PopoverContent>
        </Popover>
      )}
      {pagesUpdated && (
        <div className="text-sm text-muted-foreground">
          {book.pages} стр. вместо {groupBook.pages}
        </div>
      )}
    </>
  );
}
