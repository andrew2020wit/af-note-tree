/** Fewer letters say too little about the word. */
const shortestTypedWord = 3;
/** One letter is faster to type than to accept. */
const shortestCompletion = 2;
/** Forms of one word have a common beginning at least this long… */
const shortestStem = 4;
/** …and differ in the letters after it, not more than this many. */
const longestEnding = 3;
/** Of all occurrences of the words that begin with the typed letters. */
const smallestStemShare = 0.3;

// Marks are the accents that are stored apart from their letters.
const wordSource = String.raw`(?<![\p{L}\p{M}\p{N}_])\p{L}[\p{L}\p{M}]*(?:['’ʼ]\p{L}[\p{L}\p{M}]*)*`;
const wordPattern = new RegExp(String.raw`${wordSource}(?![\p{L}\p{M}\p{N}_])`, 'gu');
const lastWordPattern = new RegExp(`${wordSource}$`, 'u');

interface CountedWord {
  /** In lower case. */
  text: string;
  spelling: string;
  count: number;
}

/** The word at the end of the text, or `null`. Words with digits do not count as words. */
export function findLastWord(text: string): string | null {
  return lastWordPattern.exec(text)?.[0] ?? null;
}

/** Words of many texts with the number of their occurrences. Suggests the rest of a typed word. */
export class WordVocabulary {
  /** Counts by spelling, in groups with the same first letters in lower case. */
  private readonly groups = new Map<string, Map<string, number>>();

  addText(text: string): void {
    this.countWords(text, 1);
  }

  /** The text must have been added before. */
  removeText(text: string): void {
    this.countWords(text, -1);
  }

  /**
   * What to add to the typed word, or `null`. The vocabulary must already have the text with the
   * typed word itself.
   *
   * Languages like Russian change the ends of words. So words that differ only in their endings are
   * taken together, and only their common beginning is suggested. The user types the ending.
   */
  findCompletion(typedWord: string): string | null {
    const typedText = typedWord.toLowerCase();

    if (typedText.length < shortestTypedWord) {
      return null;
    }

    const words = this.findWords(typedText);
    const sameWordCount = countOccurrences(words.filter(({ text }) => text === typedText));

    // One occurrence is the typed word itself.
    if (sameWordCount > 1) {
      return null;
    }

    const longerWords = words.filter(({ text }) => text.length > typedText.length);
    const stem = findStem(longerWords, typedText.length + shortestCompletion);

    if (stem === null) {
      return null;
    }

    const completion = findSpelling(longerWords, stem).slice(typedText.length);

    return isInCapitals(typedWord) ? completion.toUpperCase() : completion;
  }

  private countWords(text: string, countChange: 1 | -1): void {
    for (const [spelling] of text.matchAll(wordPattern)) {
      if (spelling.length < shortestTypedWord) {
        continue;
      }

      const groupKey = spelling.slice(0, shortestTypedWord).toLowerCase();
      let group = this.groups.get(groupKey);

      if (!group) {
        group = new Map();
        this.groups.set(groupKey, group);
      }

      const count = (group.get(spelling) ?? 0) + countChange;

      if (count > 0) {
        group.set(spelling, count);
      } else {
        group.delete(spelling);

        if (group.size === 0) {
          this.groups.delete(groupKey);
        }
      }
    }
  }

  private findWords(beginning: string): CountedWord[] {
    const group = this.groups.get(beginning.slice(0, shortestTypedWord)) ?? [];

    return [...group]
      .map(([spelling, count]) => ({ text: spelling.toLowerCase(), spelling, count }))
      .filter(
        // A few capital letters become two characters, so the parts of the word would not match.
        ({ text, spelling }) => text.startsWith(beginning) && text.length === spelling.length,
      );
  }
}

/** The common beginning of the forms that occur most often. The longest one of equal. */
function findStem(words: readonly CountedWord[], shortestLength: number): string | null {
  const stemCounts = new Map<string, number>();

  for (const { text, count } of words) {
    const firstLength = Math.max(shortestLength, shortestStem, text.length - longestEnding);

    for (let length = firstLength; length <= text.length; length++) {
      const stem = text.slice(0, length);

      if (isWholeLetterAt(text, length)) {
        stemCounts.set(stem, (stemCounts.get(stem) ?? 0) + count);
      }
    }
  }

  let bestStem: string | null = null;
  let bestCount = 0;

  for (const [stem, count] of stemCounts) {
    if (count > bestCount || (count === bestCount && stem.length > (bestStem?.length ?? 0))) {
      bestStem = stem;
      bestCount = count;
    }
  }

  return bestCount >= countOccurrences(words) * smallestStemShare ? bestStem : null;
}

/** Whether the text can be cut here: after a letter, and not between a letter and its accent. */
function isWholeLetterAt(text: string, length: number): boolean {
  return /[\p{L}\p{M}]$/u.test(text.slice(0, length)) && !/^\p{M}/u.test(text.slice(length));
}

/** The stem as it is written in the text most often. */
function findSpelling(words: readonly CountedWord[], stem: string): string {
  const spellingCounts = new Map<string, number>();

  for (const { text, spelling, count } of words) {
    if (text.startsWith(stem)) {
      const stemSpelling = spelling.slice(0, stem.length);
      spellingCounts.set(stemSpelling, (spellingCounts.get(stemSpelling) ?? 0) + count);
    }
  }

  const [mostFrequent] = [...spellingCounts].sort(
    ([, firstCount], [, secondCount]) => secondCount - firstCount,
  );

  return mostFrequent?.[0] ?? stem;
}

function countOccurrences(words: readonly CountedWord[]): number {
  return words.reduce((sum, { count }) => sum + count, 0);
}

function isInCapitals(word: string): boolean {
  return word === word.toUpperCase() && word !== word.toLowerCase();
}
