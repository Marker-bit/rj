import type { Book } from "@/lib/api-types";
import { isRenderableImageSrc } from "@/lib/image-url";
import {
  compareReadingEventDates,
  isBookComplete,
  reachedPageCount,
} from "@/lib/reading-events";
import {
  BookOpen,
  BookOpenCheck,
  BookOpenTextIcon,
  ChevronDown,
  Edit,
  Pencil,
  Share,
  Trash,
} from "lucide-react";
import Image from "next/image";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { DialogTitle } from "@/components/ui/dialog";
import { DrawerDialog } from "@/components/ui/drawer-dialog";
import { dateToString } from "@/lib/date";
import { declOfNum } from "@/lib/utils";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import { BookDialog } from "@/components/book/book-view";

export function BookInfoModal({
  open,
  setOpen,
  book,
  setActiveDialog,
}: {
  open: boolean;
  setOpen: (b: boolean) => void;
  book: Book;
  setActiveDialog: (dialog: BookDialog | null) => void;
}) {
  const complete = isBookComplete(book);
  const hasEvents = book.readEvents.length > 0;

  return (
    <DrawerDialog open={open} onOpenChange={setOpen} className="min-w-[50vw]">
      <DialogTitle className="hidden">{book.title}</DialogTitle>
      <div className="mt-2 flex flex-col gap-2">
        <div className="flex">
          {book.coverUrl && isRenderableImageSrc(book.coverUrl) && (
            <Image
              src={book.coverUrl}
              alt={`Обложка книги «${book.title}»`}
              width={500}
              height={500}
              className="h-52 w-auto rounded-md"
            />
          )}
          <div className="m-2 mt-0 flex flex-col">
            <div className="text-xl font-bold">{book.title}</div>
            <div className="text-sm">{book.author}</div>
            <div className="text-sm">
              {book.pages}{" "}
              {declOfNum(book.pages, ["страница", "страницы", "страниц"])}
            </div>
            <div className="w-fit">
              {complete && <Badge>Прочитана</Badge>}
              {!hasEvents && <Badge>Запланирована</Badge>}
              {hasEvents && !complete && <Badge>Читается</Badge>}
            </div>
            {book.description && (
              <button
                type="button"
                className="relative mt-2 line-clamp-5 cursor-pointer overflow-hidden text-left text-wrap font-sans text-black/70 dark:text-white/70"
                onClick={() => setActiveDialog("description")}
              >
                {book.description}
              </button>
            )}
          </div>
        </div>
        {book.readEvents.length > 0 && (
          <Collapsible>
            <div className="flex items-center justify-between gap-4">
              События
              <CollapsibleTrigger asChild className="group">
                <Button variant="ghost" size="icon">
                  <ChevronDown className="size-4 group-data-[state=open]:rotate-180 transition" />
                </Button>
              </CollapsibleTrigger>
            </div>
            <CollapsibleContent>
              <div className="flex flex-col gap-2">
                {book.readEvents
                  .toSorted((a, b) => compareReadingEventDates(b, a))
                  .map((event) => (
                    <div className="flex items-center gap-2" key={event.id}>
                      {reachedPageCount(event.pagesRead, book.pages) ? (
                        <>
                          <BookOpenCheck className="size-4 text-green-500" />
                          <div className="flex flex-col">
                            <div>Книга прочитана!</div>
                            <div className="text-xs text-black/50 dark:text-white/50">
                              {dateToString(new Date(event.readAt))}
                            </div>
                          </div>
                        </>
                      ) : (
                        <>
                          <BookOpen className="size-4" />
                          <div className="flex flex-col">
                            <div>
                              {event.pagesRead}{" "}
                              {declOfNum(event.pagesRead, [
                                "страница",
                                "страницы",
                                "страниц",
                              ])}{" "}
                              прочитано
                            </div>
                            <div className="text-xs text-black/50 dark:text-white/50">
                              {dateToString(new Date(event.readAt))}
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  ))}
              </div>
            </CollapsibleContent>
          </Collapsible>
        )}

        <h3>Коллекции</h3>
        <div className="flex flex-col gap-2">
          {book.collections.map((collection) => (
            <div className="flex flex-col gap-2" key={collection.id}>
              <h4 className="text-lg">{collection.name}</h4>
            </div>
          ))}
          <Button
            variant="outline"
            onClick={() => setActiveDialog("collections")}
          >
            <Pencil /> Редактировать коллекции
          </Button>
        </div>
        <div className="grid lg:grid-cols-2 gap-2">
          <Button
            className="gap-2"
            variant="outline"
            onClick={() => setActiveDialog("share")}
          >
            <Share />
            Поделиться
          </Button>
          <Button
            className="gap-2"
            variant="outline"
            onClick={() => setActiveDialog("edit")}
          >
            <Edit />
            Редактировать
          </Button>
          <Button
            variant="destructive"
            onClick={() => setActiveDialog("delete")}
          >
            <Trash />
            Удалить
          </Button>
          {!complete && (
            <>
              <Button
                className="gap-2"
                variant="outline"
                onClick={() => setActiveDialog("done")}
              >
                <BookOpenCheck />
                Прочитана
              </Button>
              <Button
                className="gap-2"
                variant="outline"
                onClick={() => setActiveDialog("read")}
              >
                <BookOpenTextIcon />
                Отметить прочтение
              </Button>
            </>
          )}
        </div>
      </div>
    </DrawerDialog>
  );
}
