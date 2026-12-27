import { type NodeContent, removeEmptyLeaves } from './note-node';

const lineBreakPattern = /\r\n|[\n\v\f\r\u0085\u2028\u2029]/;
const forbiddenCharactersPattern = /[\t\n\v\f\r\u0085\u2028\u2029]/g;

export function hasLineBreak(text: string): boolean {
  return lineBreakPattern.test(text);
}

/** Replaces each character that node text cannot contain with a space. Keeps the length. */
export function replaceForbiddenCharacters(text: string): string {
  return text.replace(forbiddenCharactersPattern, ' ');
}

/**
 * Reads nodes from the note file format: one line per node, leading tabs for depth.
 * Accepts any text. Uneven indentation is corrected, so the result is always valid.
 */
export function parseNodes(text: string): NodeContent[] {
  const contents: NodeContent[] = [];
  const parentIndentations: number[] = [];
  const lines = text.replace(/^\uFEFF/, '').split(lineBreakPattern);

  for (const line of lines) {
    const indentation = line.search(/[^\t]|$/);

    while ((parentIndentations.at(-1) ?? -1) >= indentation) {
      parentIndentations.pop();
    }

    contents.push({
      depth: parentIndentations.length,
      text: replaceForbiddenCharacters(line).trim(),
    });
    parentIndentations.push(indentation);
  }

  return removeEmptyLeaves(contents);
}

/** Writes nodes in the note file format, without a line break at the end. */
export function serializeNodes(contents: readonly NodeContent[]): string {
  const trimmedContents = contents.map(({ depth, text }) => ({ depth, text: text.trim() }));

  return removeEmptyLeaves(trimmedContents)
    .map((content) => '\t'.repeat(content.depth) + content.text)
    .join('\n');
}

/** Content of a note file. */
export function serializeNote(contents: readonly NodeContent[]): string {
  const text = serializeNodes(contents);

  return text === '' ? '' : `${text}\n`;
}
