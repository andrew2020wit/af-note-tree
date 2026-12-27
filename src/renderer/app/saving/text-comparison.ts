export interface ComparedLine {
  text: string;
  isDifferent: boolean;
}

export interface TextComparison {
  firstLines: ComparedLine[];
  secondLines: ComparedLine[];
}

/** Marks everything between the common beginning and the common end of two note files. */
export function compareTexts(firstText: string, secondText: string): TextComparison {
  const firstLines = splitLines(firstText);
  const secondLines = splitLines(secondText);
  const shortestLength = Math.min(firstLines.length, secondLines.length);
  let startCount = 0;
  let endCount = 0;

  while (startCount < shortestLength && firstLines[startCount] === secondLines[startCount]) {
    startCount++;
  }

  while (
    endCount < shortestLength - startCount &&
    firstLines.at(-1 - endCount) === secondLines.at(-1 - endCount)
  ) {
    endCount++;
  }

  const markLines = (lines: readonly string[]): ComparedLine[] =>
    lines.map((text, i) => ({
      text,
      isDifferent: i >= startCount && i < lines.length - endCount,
    }));

  return { firstLines: markLines(firstLines), secondLines: markLines(secondLines) };
}

/** A line break at the end of the file is not one more line. */
function splitLines(text: string): string[] {
  return text === '' ? [] : text.replace(/\r?\n$/, '').split(/\r?\n/);
}
