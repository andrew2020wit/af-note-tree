import { describe, expect, it } from 'vitest';

import { parseNodes, serializeNodes, serializeNote } from './note-format';

describe('parseNodes', () => {
  it('reads depth from leading tabs', () => {
    expect(parseNodes('Groceries\n\tVegetables\n\t\tCarrots\n\tBread\nCall the bank\n')).toEqual([
      { depth: 0, text: 'Groceries' },
      { depth: 1, text: 'Vegetables' },
      { depth: 2, text: 'Carrots' },
      { depth: 1, text: 'Bread' },
      { depth: 0, text: 'Call the bank' },
    ]);
  });

  it.each(['A\r\n\tB\r\n', '\uFEFFA\n\tB', 'A\r\tB', 'A\u2028\tB'])('accepts %j', (text) => {
    expect(parseNodes(text)).toEqual([
      { depth: 0, text: 'A' },
      { depth: 1, text: 'B' },
    ]);
  });

  it('makes a line that is too deep a direct child', () => {
    expect(serializeNodes(parseNodes('A\n\t\t\tB\n\t\t\tC\n\tD'))).toBe('A\n\tB\n\tC\n\tD');
  });

  it('removes common indentation', () => {
    expect(serializeNodes(parseNodes('\t\tA\n\t\t\tB\n\t\tC'))).toBe('A\n\tB\nC');
  });

  it('replaces tabs inside the text and trims it', () => {
    expect(parseNodes('\t  A\tB \t')).toEqual([{ depth: 0, text: 'A B' }]);
  });

  it('drops empty nodes without children and keeps the others', () => {
    expect(parseNodes('A\n\n\t\nB\n\t\n\t\tC\n\n')).toEqual([
      { depth: 0, text: 'A' },
      { depth: 0, text: 'B' },
      { depth: 1, text: '' },
      { depth: 2, text: 'C' },
    ]);
  });

  it('returns nothing for blank text', () => {
    expect(parseNodes('')).toEqual([]);
    expect(parseNodes(' \n\t\n')).toEqual([]);
  });
});

describe('serializeNote', () => {
  it('ends with a line break', () => {
    expect(serializeNote(parseNodes('A\n\tB'))).toBe('A\n\tB\n');
  });

  it('is empty for an empty note', () => {
    expect(serializeNote([{ depth: 0, text: '' }])).toBe('');
  });

  it('does not depend on spaces that will be trimmed later', () => {
    expect(serializeNote([{ depth: 0, text: ' A ' }])).toBe('A\n');
  });
});
