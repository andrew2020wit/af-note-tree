import type { BookProblem, NoteTreeItem } from '../../shared/library';
import { flattenNotes } from '../../shared/note-tree';
import { isIdentifier } from './identifiers';

/** Of a new book. It stays while nothing in the book needs a newer one. */
export const initialFormatVersion = 1;
/** Earlier versions of the application would remove links to notes, so they must not open the book. */
export const linkFormatVersion = 2;
const newestFormatVersion = linkFormatVersion;

export interface BookContent {
  name: string;
  notes: NoteTreeItem[];
}

export type ParsedBook =
  | { status: 'available'; formatVersion: number; content: BookContent }
  | { status: 'unreadable'; problem: BookProblem };

export function serializeBook({ name, notes }: BookContent, formatVersion: number): string {
  return `${JSON.stringify({ formatVersion, name, notes: notes.map(toStoredNote) }, null, 2)}\n`;
}

/** Reads book.json. A file that is not fully understood is reported, never corrected. */
export function parseBook(text: string): ParsedBook {
  let value: unknown;

  try {
    value = JSON.parse(text);
  } catch {
    return { status: 'unreadable', problem: 'invalidBookFile' };
  }

  if (!isRecord(value) || !Number.isInteger(value['formatVersion'])) {
    return { status: 'unreadable', problem: 'invalidBookFile' };
  }

  const formatVersion = Number(value['formatVersion']);

  if (formatVersion > newestFormatVersion) {
    return { status: 'unreadable', problem: 'newerFormatVersion' };
  }

  const name = value['name'];
  const notes = parseNotes(value['notes']);

  if (!isName(name) || !notes) {
    return { status: 'unreadable', problem: 'invalidBookFile' };
  }

  const noteIds = flattenNotes(notes).map((note) => note.id);

  if (new Set(noteIds).size !== noteIds.length) {
    return { status: 'unreadable', problem: 'invalidBookFile' };
  }

  return { status: 'available', formatVersion, content: { name, notes } };
}

function toStoredNote({ id, name, children }: NoteTreeItem): object {
  return children.length === 0 ? { id, name } : { id, name, children: children.map(toStoredNote) };
}

function parseNotes(value: unknown): NoteTreeItem[] | null {
  if (!Array.isArray(value)) {
    return null;
  }

  const notes: NoteTreeItem[] = [];

  for (const item of value as unknown[]) {
    if (!isRecord(item)) {
      return null;
    }

    const { id, name } = item;
    const children = parseNotes(item['children'] ?? []);

    if (!isIdentifier(id) || !isName(name) || !children) {
      return null;
    }

    notes.push({ id, name, children });
  }

  return notes;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isName(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}
