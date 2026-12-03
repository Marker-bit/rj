import { BookStatus } from "@/generated/prisma/enums";
import { toggleBookStatusRoute } from "@/lib/book-status-route";

export const POST = toggleBookStatusRoute(BookStatus.ARCHIVED, "archived");
