import type { Book } from './library';

/** Books are sorted by name. A book that cannot be read has only its id. */
export function compareBooks(firstBook: Book, secondBook: Book): number {
  return (
    getBookLabel(firstBook).localeCompare(getBookLabel(secondBook), undefined, { numeric: true }) ||
    firstBook.id.localeCompare(secondBook.id)
  );
}

export function getBookLabel(book: Book): string {
  return book.status === 'available' ? book.name : book.id;
}
