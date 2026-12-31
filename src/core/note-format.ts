import { type FormattedText, trimText } from './formatted-text';
import { parseMarkup, serializeMarkup } from './markup';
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
 * Reads nodes from the note file format: one line per node, leading tabs for depth, tags for bold
 * text and links. Accepts any text. Uneven indentation is corrected and other HTML tags are removed,
 * so the result is always valid.
 */
export function parseNodes(text: string): NodeContent[] {
  return parseLines(text, parseMarkup);
}

/** Reads nodes from the text of another program. Tags are a usual text there. */
export function parsePlainNodes(text: string): NodeContent[] {
  return parseLines(text, (lineText) => ({ text: lineText }));
}

function parseLines(text: string, parseText: (lineText: string) => FormattedText): NodeContent[] {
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
      ...trimText(parseText(replaceForbiddenCharacters(line))),
    });
    parentIndentations.push(indentation);
  }

  return removeEmptyLeaves(contents);
}

/** Writes nodes in the note file format, without a line break at the end. */
export function serializeNodes(contents: readonly NodeContent[]): string {
  return serializeLines(contents, serializeMarkup);
}

/** The same without the format, for other programs. */
export function serializePlainNodes(contents: readonly NodeContent[]): string {
  return serializeLines(contents, ({ text }) => text);
}

function serializeLines(
  contents: readonly NodeContent[],
  serializeText: (formattedText: FormattedText) => string,
): string {
  const trimmedContents = contents.map((content) => ({
    depth: content.depth,
    ...trimText(content),
  }));

  return removeEmptyLeaves(trimmedContents)
    .map((content) => '\t'.repeat(content.depth) + serializeText(content))
    .join('\n');
}

/** Content of a note file. */
export function serializeNote(contents: readonly NodeContent[]): string {
  const text = serializeNodes(contents);

  return text === '' ? '' : `${text}\n`;
}
