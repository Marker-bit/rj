import { isBookComplete } from "@/lib/reading-events";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { db } from "@/lib/db";
import { isRenderableImageSrc } from "@/lib/image-url";
import { validateRequest } from "@/lib/server-validate-request";
import { publicUserSelect } from "@/lib/user-select";
import { declOfNum } from "@/lib/utils";
import { CloneButton } from "./clone-button";

export default async function Page(props: {
  params: Promise<{ linkId: string }>;
}) {
  const params = await props.params;
  const { user } = await validateRequest();
  const book = await db.$transaction(
    async (tx) =>
      tx.book.findFirst({
        where: { links: { some: { id: params.linkId } } },
        include: {
          readEvents: { orderBy: [{ pagesRead: "desc" }, { readAt: "desc" }] },
          user: { select: publicUserSelect },
        },
      }),
    { isolationLevel: "RepeatableRead" },
  );
  if (!book) {
    notFound();
  }
  return (
    <div className="p-2 max-sm:mb-[15vh]">
      <div
        className="group relative flex gap-2 rounded-md border p-2"
        id={`book-${book.id}`}
      >
        {book.coverUrl && isRenderableImageSrc(book.coverUrl) && (
          <Image
            src={book.coverUrl}
            alt={`Обложка книги «${book.title}»`}
            width={500}
            height={500}
            className="h-40 w-auto rounded-md"
          />
        )}
        <div className="flex flex-col gap-1">
          <div className="text-3xl font-bold">{book.title}</div>
          <div className="-mt-1 text-zinc-500">{book.author}</div>
          {book.readEvents.length === 0 ? (
            <Badge className="w-fit">Запланирована</Badge>
          ) : isBookComplete(book) ? (
            <Badge className="w-fit">Прочитана</Badge>
          ) : (
            <Badge className="w-fit">
              {book.readEvents[0]?.pagesRead} / {book.pages}{" "}
              {declOfNum(book.pages, [
                "страница прочитана",
                "страницы прочитаны",
                "страниц прочитано",
              ])}
            </Badge>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={
                book.userId === user?.id
                  ? "/profile"
                  : `/profile/${book.user.username}`
              }
              className="w-fit"
            >
              <div className="flex w-fit gap-2 rounded-xl border p-2 pr-5">
                <Avatar>
                  <AvatarImage src={book.user?.avatarUrl} />
                  <AvatarFallback>
                    {book.user?.firstName?.[0]}
                    {book.user?.lastName?.[0]}
                  </AvatarFallback>
                </Avatar>
                {book.userId === user?.id ? (
                  <div className="my-auto text-sm font-semibold">Вы</div>
                ) : (
                  <div className="flex flex-col">
                    <div className="text-sm font-semibold">
                      {book.user.firstName} {book.user.lastName}
                    </div>
                    <div className="text-sm text-zinc-500">
                      @{book.user.username}
                    </div>
                  </div>
                )}
              </div>
            </Link>
            {user ? (
              <CloneButton linkId={params.linkId} />
            ) : (
              <Button variant="outline" asChild>
                <Link
                  href={`/auth/login?returnTo=${encodeURIComponent(`/sharedbook/${params.linkId}`)}`}
                >
                  Войти, чтобы скопировать
                </Link>
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
