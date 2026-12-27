/**
 * Whether the pressed key is the given Latin letter. On layouts without Latin letters, such
 * as Ukrainian, shortcuts are found by the place of the key.
 */
export function isLetterKey(event: KeyboardEvent, letter: string): boolean {
  return findLetter(event) === letter.toUpperCase();
}

/** The comma has other places and other keys on some layouts, for example on Ukrainian ones. */
export function isCommaKey({ key, code }: KeyboardEvent): boolean {
  return key === ',' || code === 'Comma';
}

/** The digit on the key, on any layout: some of them need Shift for digits. */
export function findDigit({ key, code }: KeyboardEvent): number | null {
  const digit = /^[0-9]$/.test(key) ? key : /^Digit([0-9])$/.exec(code)?.[1];

  return digit === undefined ? null : Number(digit);
}

/** The pressed keys in one form, for example `Ctrl+Shift+Z` or `Alt+ArrowUp`. */
export function getShortcut(event: KeyboardEvent): string {
  const names = [
    event.ctrlKey && 'Ctrl',
    event.altKey && 'Alt',
    event.shiftKey && 'Shift',
    event.metaKey && 'Meta',
    findLetter(event) ?? event.key,
  ];

  return names.filter((name) => name !== false).join('+');
}

function findLetter({ key, code }: KeyboardEvent): string | undefined {
  return /^[a-z]$/i.test(key) ? key.toUpperCase() : /^Key([A-Z])$/.exec(code)?.[1];
}
