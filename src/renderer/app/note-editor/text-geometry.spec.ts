import { findElementIndexAt, findLineIndex, findLineIndexAt, findWord } from './text-geometry';

const lines = [
  { start: 0, end: 10, isLast: false, top: 0, bottom: 20 },
  { start: 10, end: 20, isLast: false, top: 24, bottom: 44 },
  { start: 20, end: 25, isLast: true, top: 48, bottom: 68 },
];

describe('lines', () => {
  it('finds the line of the cursor', () => {
    expect(findLineIndex(lines, { offset: 0, isAtLineEnd: false })).toBe(0);
    expect(findLineIndex(lines, { offset: 10, isAtLineEnd: false })).toBe(1);
    expect(findLineIndex(lines, { offset: 10, isAtLineEnd: true })).toBe(0);
    expect(findLineIndex(lines, { offset: 25, isAtLineEnd: false })).toBe(2);
  });

  it('finds the closest line at a height', () => {
    expect([-5, 10, 30, 500].map((y) => findLineIndexAt(lines, y))).toEqual([0, 0, 1, 2]);
  });
});

describe('findElementIndexAt', () => {
  it('finds the closest element at a height', () => {
    const elements = [20, 60, 80].map((bottom) => {
      const element = document.createElement('div');
      element.getBoundingClientRect = () => ({ bottom }) as DOMRect;

      return element;
    });

    const findIndex = (y: number): number => findElementIndexAt(elements, y);
    expect([-10, 19, 20, 59, 60, 500].map(findIndex)).toEqual([0, 0, 1, 1, 2, 2]);
  });
});

describe('findWord', () => {
  it('finds words of any alphabet, and spaces between them', () => {
    expect(findWord("it's їжак", 1)).toEqual({ start: 0, end: 4 });
    expect(findWord("it's їжак", 9)).toEqual({ start: 5, end: 9 });
    expect(findWord('a  b', 1)).toEqual({ start: 1, end: 3 });
    expect(findWord('', 0)).toEqual({ start: 0, end: 0 });
  });
});
