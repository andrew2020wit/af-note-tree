import { parseNodes } from '../../../core';
import { type SearchedNote, searchNotes, type SearchResult } from './note-search';

function createNote(name: string, text: string): SearchedNote {
  return {
    reference: { bookId: 'book', noteId: name },
    bookName: 'Book',
    parentNames: [],
    name,
    text,
    readNodes: () => parseNodes(text),
  };
}

/** For example `Note 2: Parent › some [match]`. */
function describeResult(result: SearchResult): string {
  const text = result.segments
    .map((segment) => (segment.isMatch ? `[${segment.text}]` : segment.text))
    .join('');

  return result.kind === 'name'
    ? text
    : `${result.note.name} ${result.nodeIndex}: ${[...result.parentTexts, text].join(' › ')}`;
}

function search(query: string, ...notes: SearchedNote[]): string[] {
  return searchNotes(notes, query, 100).results.map(describeResult);
}

describe('searchNotes', () => {
  it('finds names first, then nodes with their parents', () => {
    const notes = [
      createNote('Work', 'Plans\n\tTea and coffee\n\t\tBuy tea\nTea'),
      createNote('Tea', 'Green'),
    ];

    expect(search('tea', ...notes)).toEqual([
      '[Tea]',
      'Work 1: Plans › [Tea] and coffee',
      'Work 2: Plans › Tea and coffee › Buy [tea]',
      'Work 3: [Tea]',
    ]);
  });

  it('ignores the case of any alphabet', () => {
    const note = createNote('Нотатки', 'Їжак і ЇЖА\nПриклад');

    expect(search('їжа', note)).toEqual(['Нотатки 0: [Їжа]к і [ЇЖА]']);
    expect(search('НОТ', note)).toEqual(['[Нот]атки']);
  });

  it('looks for the whole query as it is written', () => {
    const note = createNote('Note', 'one two\ntwo one\na.b\naxb\n(x');

    expect(search('one two', note)).toEqual(['Note 0: [one two]']);
    expect(search('a.b', note)).toEqual(['Note 2: [a.b]']);
    expect(search('(', note)).toEqual(['Note 4: [(]x']);
  });

  it('finds nothing for an empty query, and ignores spaces around other ones', () => {
    const note = createNote('Note', 'some text');

    expect(search('', note)).toEqual([]);
    expect(search('  ', note)).toEqual([]);
    expect(search(' some ', note)).toEqual(['Note 0: [some] text']);
  });

  it('understands files changed outside the application', () => {
    const note = createNote('Note', '\uFEFFFirst\r\n\t\tone\ttwo\r\n');

    expect(search('one two', note)).toEqual(['Note 1: First › [one two]']);
    // Neither an indent nor a line break is text.
    expect(search('first one', note)).toEqual([]);
  });

  it('keeps the match visible in a long text', () => {
    const [description] = search(
      'match',
      createNote('Note', `${'before '.repeat(50)}match${' after'.repeat(100)}`),
    );

    expect(description).toMatch(/^Note 0: …before (before )+\[match\]( after)+( \w+)?…$/);
    expect(description?.length).toBeLessThan(350);
  });

  it('points to the match in the whole text', () => {
    const text = `${'x'.repeat(200)} İstanbul match`;
    const [result] = searchNotes([createNote('Note', text)], 'MATCH', 100).results;

    expect(result?.kind === 'node' && result.matchRange).toEqual({
      start: text.length - 5,
      end: text.length,
    });
  });

  it('stops at the limit without reading the other notes', () => {
    const notes = [createNote('A', 'a\na\na'), createNote('B', 'a')];
    notes[1]!.readNodes = () => {
      throw new Error('This note must not be read');
    };

    expect(searchNotes(notes, 'a', 3)).toMatchObject({ hasMore: true });
    expect(searchNotes(notes, 'a', 3).results).toHaveLength(3);
    expect(searchNotes([createNote('B', 'a')], 'a', 1)).toMatchObject({ hasMore: false });
  });
});
