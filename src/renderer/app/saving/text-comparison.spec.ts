import { compareTexts, type ComparedLine } from './text-comparison';

/** Lines with `*` before the different ones. */
function describeLines(lines: readonly ComparedLine[]): string[] {
  return lines.map(({ text, isDifferent }) => (isDifferent ? '*' : '') + text);
}

describe('compareTexts', () => {
  it.each([
    ['a\nb\nc\n', 'a\nx\ny\nc\n', ['a', '*b', 'c'], ['a', '*x', '*y', 'c']],
    ['a\na\n', 'a\n', ['a', '*a'], ['a']],
    ['', 'a\n', [], ['*a']],
    ['a\n', 'a\r\n', ['a'], ['a']],
  ])('marks different lines of %j and %j', (firstText, secondText, firstLines, secondLines) => {
    const comparison = compareTexts(firstText, secondText);

    expect(describeLines(comparison.firstLines)).toEqual(firstLines);
    expect(describeLines(comparison.secondLines)).toEqual(secondLines);
  });
});
