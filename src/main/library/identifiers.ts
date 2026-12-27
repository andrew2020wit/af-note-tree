import { randomInt } from 'node:crypto';

const characters = 'abcdefghijklmnopqrstuvwxyz0123456789';
const identifierLength = 8;

export function createIdentifier(usedIdentifiers: ReadonlySet<string> = new Set()): string {
  for (;;) {
    const identifier = Array.from(
      { length: identifierLength },
      () => characters[randomInt(characters.length)],
    ).join('');

    if (!usedIdentifiers.has(identifier)) {
      return identifier;
    }
  }
}

/** Identifiers become file names, so anything else must never reach the file system. */
export function isIdentifier(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9]{8}$/.test(value);
}
