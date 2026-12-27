import { getShortcut, isLetterKey } from './keyboard';

describe('getShortcut', () => {
  it('lists modifiers in the same order', () => {
    const event = new KeyboardEvent('keydown', {
      key: 'ArrowUp',
      shiftKey: true,
      altKey: true,
      ctrlKey: true,
    });

    expect(getShortcut(event)).toBe('Ctrl+Alt+Shift+ArrowUp');
  });

  it('finds letters on layouts without Latin letters', () => {
    const event = new KeyboardEvent('keydown', { key: 'я', code: 'KeyZ', ctrlKey: true });

    expect(getShortcut(event)).toBe('Ctrl+Z');
    expect(isLetterKey(event, 'z')).toBe(true);
  });

  it('prefers the letter to the place of the key', () => {
    const event = new KeyboardEvent('keydown', { key: 'y', code: 'KeyZ', ctrlKey: true });

    expect(getShortcut(event)).toBe('Ctrl+Y');
  });
});
