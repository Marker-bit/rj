import { ShelfPage } from "../shelf-page";

export default function Page({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  return <ShelfPage list="archive" searchParams={searchParams} />;
}
