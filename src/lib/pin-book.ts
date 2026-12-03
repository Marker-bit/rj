/** Moves the book with the given ID to the front, if it is in the list. */
export function pinBook<T extends { id: string }>(
  books: T[],
  id: string | undefined,
): T[] {
  const pinned = books.find((book) => book.id === id);
  return pinned ? [pinned, ...books.filter((book) => book !== pinned)] : books;
}
