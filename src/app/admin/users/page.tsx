import { clampPage } from "@/lib/clamp-page";
import { db } from "@/lib/db";
import { requireAdminPage } from "@/lib/require-admin";
import { publicUserSelect } from "@/lib/user-select";
import { declOfNum } from "@/lib/utils";
import AdminPagination from "../pagination";
import UserTable from "./table";

export default async function Page(props: {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  await requireAdminPage();
  const searchParams = await props.searchParams;
  const pageSize = 20;
  const fullCount = await db.user.count();
  const totalPages = Math.ceil(fullCount / pageSize);
  const page = clampPage(searchParams?.page, totalPages);
  const users = await db.user.findMany({
    select: {
      ...publicUserSelect,
      registeredAt: true,
      books: true,
    },
    orderBy: {
      registeredAt: "desc",
    },
    skip: (page - 1) * pageSize,
    take: pageSize,
  });
  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="flex flex-col">
        <h1 className="text-3xl font-bold">Пользователей</h1>
        <p className="text-muted-foreground">
          {fullCount}{" "}
          {declOfNum(fullCount, [
            "пользователь",
            "пользователя",
            "пользователей",
          ])}
        </p>
      </div>
      <UserTable users={users} />
      <AdminPagination currentPage={page} totalPages={totalPages} />
    </div>
  );
}
