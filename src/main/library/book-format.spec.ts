import { describe, expect, it } from 'vitest';

import { type BookContent, parseBook, serializeBook } from './book-format';

const content: BookContent = {
  name: 'Work',
  notes: [
    {
      id: 'k3f9x2ab',
      name: 'Project',
      children: [{ id: 'p7m1q8zd', name: 'Ideas', children: [] }],
    },
  ],
};

function serializeWith(change: object): string {
  return JSON.stringify({ formatVersion: 1, name: 'Work', notes: [], ...change });
}

describe('book format', () => {
  it('writes the documented format', () => {
    expect(serializeBook(content, 1)).toBe(`{
  "formatVersion": 1,
  "name": "Work",
  "notes": [
    {
      "id": "k3f9x2ab",
      "name": "Project",
      "children": [
        {
          "id": "p7m1q8zd",
          "name": "Ideas"
        }
      ]
    }
  ]
}
`);
  });

  it.each([1, 2])('reads what it writes in the format %i', (formatVersion) => {
    expect(parseBook(serializeBook(content, formatVersion))).toEqual({
      status: 'available',
      formatVersion,
      content,
    });
  });

  it.each([
    '',
    '{',
    'null',
    '[]',
    serializeWith({ formatVersion: '1' }),
    serializeWith({ name: ' ' }),
    serializeWith({ notes: null }),
    serializeWith({ notes: [{ id: '../../x', name: 'A' }] }),
    serializeWith({ notes: [{ id: 'k3f9x2ab' }] }),
    serializeWith({ notes: [{ id: 'k3f9x2ab', name: 'A', children: {} }] }),
    serializeWith({
      notes: [
        { id: 'k3f9x2ab', name: 'A' },
        { id: 'k3f9x2ab', name: 'B' },
      ],
    }),
  ])('reports a damaged file: %s', (text) => {
    expect(parseBook(text)).toEqual({ status: 'unreadable', problem: 'invalidBookFile' });
  });

  it('reports a newer format', () => {
    expect(parseBook(serializeWith({ formatVersion: 3, notes: 'unknown' }))).toEqual({
      status: 'unreadable',
      problem: 'newerFormatVersion',
    });
  });
});
