import { findParentIndex, type NodeContent, type Range } from '../../../core';
import type { NoteReference } from '../../../shared/settings';

/** A note as the search sees it. */
export interface SearchedNote {
  reference: NoteReference;
  bookName: string;
  /** Names of the notes above it, from the top level down. */
  parentNames: readonly string[];
  name: string;
  /** Text of the note file without tags. The file may have been changed outside the application. */
  text: string;
  /** Called only for notes with matching text, because reading nodes takes much longer. */
  readNodes: () => readonly NodeContent[];
}

export interface TextSegment {
  text: string;
  isMatch: boolean;
}

export interface NameResult {
  kind: 'name';
  note: SearchedNote;
  segments: TextSegment[];
}

export interface NodeResult {
  kind: 'node';
  note: SearchedNote;
  nodeIndex: number;
  /** The first match in the text of the node. */
  matchRange: Range;
  segments: TextSegment[];
  /** Texts of the nodes above it, from the top level down. */
  parentTexts: string[];
}

export type SearchResult = NameResult | NodeResult;

export interface SearchResults {
  results: SearchResult[];
  /** There are more results than the limit. */
  hasMore: boolean;
}

/** Long text is cut, so that the match is always visible. */
const longestTextBeforeMatch = 60;
const longestTextAfterMatch = 240;

/**
 * Finds the query as a whole, regardless of the case. Names come first, then nodes, both in
 * the order of the notes. The search stops at the limit, which keeps frequent letters cheap.
 */
export function searchNotes(
  notes: readonly SearchedNote[],
  query: string,
  limit: number,
): SearchResults {
  const pattern = createSearchPattern(query);
  const results: SearchResult[] = [];

  if (!pattern) {
    return { results, hasMore: false };
  }

  for (const result of findResults(notes, pattern)) {
    if (results.length === limit) {
      return { results, hasMore: true };
    }

    results.push(result);
  }

  return { results, hasMore: false };
}

/** Returns `null` when there is nothing to search for. */
function createSearchPattern(query: string): RegExp | null {
  const words = query.trim().split(/\s/);

  if (words.join('') === '') {
    return null;
  }

  // A tab inside the text of a node is allowed in the file, and becomes a space on reading.
  return new RegExp(words.map((word) => RegExp.escape(word)).join('[ \\t]'), 'i');
}

function* findResults(notes: readonly SearchedNote[], pattern: RegExp): Generator<SearchResult> {
  for (const note of notes) {
    const matchRange = findMatch(note.name, pattern);

    if (matchRange) {
      yield { kind: 'name', note, segments: createSegments(note.name, pattern, matchRange) };
    }
  }

  for (const note of notes) {
    if (!pattern.test(note.text)) {
      continue;
    }

    const nodes = note.readNodes();

    for (const [nodeIndex, { text }] of nodes.entries()) {
      const matchRange = findMatch(text, pattern);

      if (matchRange) {
        yield {
          kind: 'node',
          note,
          nodeIndex,
          matchRange,
          segments: createSegments(text, pattern, matchRange),
          parentTexts: findParentTexts(nodes, nodeIndex),
        };
      }
    }
  }
}

function findMatch(text: string, pattern: RegExp): Range | null {
  const match = pattern.exec(text);

  return match && { start: match.index, end: match.index + match[0].length };
}

/** Splits the text around the first match into matching and other parts. */
function createSegments(text: string, pattern: RegExp, firstMatchRange: Range): TextSegment[] {
  const start =
    firstMatchRange.start > longestTextBeforeMatch
      ? findWordStart(text, firstMatchRange.start - longestTextBeforeMatch, firstMatchRange.start)
      : 0;
  const end = Math.min(firstMatchRange.end + longestTextAfterMatch, text.length);
  const segments: TextSegment[] = [];
  let position = start;
  let matchRange: Range | null = firstMatchRange;

  while (matchRange) {
    segments.push(
      { text: text.slice(position, matchRange.start), isMatch: false },
      { text: text.slice(matchRange.start, matchRange.end), isMatch: true },
    );
    position = matchRange.end;
    const nextMatchRange = findMatch(text.slice(position, end), pattern);
    matchRange = nextMatchRange && {
      start: position + nextMatchRange.start,
      end: position + nextMatchRange.end,
    };
  }

  segments.push({ text: text.slice(position, end), isMatch: false });

  if (start > 0) {
    segments.unshift({ text: '…', isMatch: false });
  }

  if (end < text.length) {
    segments.push({ text: '…', isMatch: false });
  }

  return segments.filter((segment) => segment.text !== '');
}

/** The first word that begins after the position, unless the limit comes earlier. */
function findWordStart(text: string, position: number, limit: number): number {
  const spaceIndex = text.slice(position, limit).search(/\s\S/);

  return spaceIndex === -1 ? position : position + spaceIndex + 1;
}

function findParentTexts(nodes: readonly NodeContent[], nodeIndex: number): string[] {
  const parentTexts: string[] = [];
  let parentIndex = findParentIndex(nodes, nodeIndex);

  while (parentIndex !== null) {
    parentTexts.unshift(nodes[parentIndex]?.text ?? '');
    parentIndex = findParentIndex(nodes, parentIndex);
  }

  return parentTexts.filter((text) => text !== '');
}
