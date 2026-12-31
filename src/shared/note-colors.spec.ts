import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  type Appearance,
  findUnreadableShare,
  getContrast,
  minimumCursorContrast,
  minimumTextContrast,
  resolveNoteColors,
} from './note-colors';
import { defaultNoteColors } from './settings';

const appearances: Appearance[] = ['light', 'dark'];

describe('getContrast', () => {
  it('follows the definition of WCAG', () => {
    expect(getContrast('#000000', '#ffffff')).toBeCloseTo(21);
    expect(getContrast('#ffffff', '#ffffff')).toBeCloseTo(1);
    expect(getContrast('#767676', '#FFFFFF')).toBeCloseTo(4.54, 2);
  });
});

describe('resolveNoteColors', () => {
  it('never changes the colors of the user', () => {
    const colors = { text: '#333333', background: '#222222', cursor: '#202020' };

    expect(resolveNoteColors('light', colors)).toEqual({
      ...colors,
      surface: colors.background,
      scheme: 'dark',
      link: '#74c2cd',
    });
  });

  it.each(appearances)('keeps the text readable on any background when it is %s', (appearance) => {
    for (let level = 0; level <= 255; level += 5) {
      const channel = level.toString(16).padStart(2, '0');

      for (const background of [`#${channel}${channel}${channel}`, `#${channel}40c0`]) {
        const { text, cursor, link } = resolveNoteColors(appearance, {
          ...defaultNoteColors,
          background,
        });

        expect(getContrast(text, background)).toBeGreaterThanOrEqual(minimumTextContrast);
        expect(getContrast(cursor, background)).toBeGreaterThanOrEqual(minimumCursorContrast);
        expect(getContrast(link, background)).toBeGreaterThanOrEqual(minimumTextContrast);
      }
    }
  });

  it('takes the scheme from the background, not from the appearance', () => {
    expect(resolveNoteColors('dark', defaultNoteColors).scheme).toBe('dark');
    expect(resolveNoteColors('dark', { ...defaultNoteColors, background: '#fbf4e4' })).toEqual({
      scheme: 'light',
      background: '#fbf4e4',
      surface: '#fbf4e4',
      text: resolveNoteColors('light', defaultNoteColors).text,
      cursor: resolveNoteColors('light', defaultNoteColors).cursor,
      link: resolveNoteColors('light', defaultNoteColors).link,
    });
  });
});

describe('a picture over the background', () => {
  const colors = { ...defaultNoteColors, background: '#ffffff' };

  it('changes the surface under the text according to its opacity and strength', () => {
    const findSurface = (color: string, strength: number): string =>
      resolveNoteColors('light', colors, { color, strength }).surface;

    expect(findSurface('#000000ff', 100)).toBe('#000000');
    expect(findSurface('#00000080', 100)).toBe('#7f7f7f');
    expect(findSurface('#000000ff', 20)).toBe('#cccccc');
    expect(findSurface('#ff000000', 100)).toBe('#ffffff');
  });

  it('gives readable default colors and leaves the background as it is', () => {
    const noteColors = resolveNoteColors('light', colors, { color: '#203040ff', strength: 100 });

    expect(noteColors).toMatchObject({ scheme: 'dark', background: '#ffffff' });
    expect(getContrast(noteColors.text, noteColors.surface)).toBeGreaterThan(minimumTextContrast);
  });

  it('is hard to read only in the parts where the contrast is low', () => {
    const noteColors = resolveNoteColors('light', { ...colors, text: '#000000' });
    const partColors = ['#ffffffff', '#000000ff', '#00000000', '#202020ff'];

    expect(findUnreadableShare(noteColors, partColors, 100)).toBe(0.5);
    expect(findUnreadableShare(noteColors, partColors, 20)).toBe(0);
  });
});

/** Solid colors from `:root` of the common styles, by name. */
function readStyleColors(appearance: Appearance): Record<string, string> {
  const styles = readFileSync(new URL('../renderer/styles.css', import.meta.url), 'utf8');
  const colorPattern = /--color-([\w-]+):\s*(?:light-dark\((#\w{6}), (#\w{6})\)|(#\w{6}));/g;

  return Object.fromEntries(
    [...styles.matchAll(colorPattern)].map(([, name = '', light, dark, common]) => [
      name,
      common ?? (appearance === 'light' ? light : dark) ?? '',
    ]),
  );
}

describe.each(appearances)('styles in the %s appearance', (appearance) => {
  const colors = readStyleColors(appearance);
  const contrast = (first: string, second: string): number =>
    getContrast(colors[first] ?? '', colors[second] ?? '');

  it('have the same colors as the note', () => {
    expect(resolveNoteColors(appearance, defaultNoteColors)).toEqual({
      scheme: appearance,
      background: colors['background'],
      surface: colors['background'],
      text: colors['text'],
      cursor: colors['accent'],
      link: colors['accent'],
    });
  });

  it('have readable text', () => {
    for (const background of ['background', 'panel', 'raised']) {
      for (const text of ['text', 'text-secondary', 'accent', 'danger', 'warning']) {
        expect(contrast(text, background), `${text} on ${background}`).toBeGreaterThanOrEqual(
          minimumTextContrast,
        );
      }
    }

    for (const [text = '', background = ''] of [
      ['on-accent', 'accent-fill'],
      ['on-accent', 'accent-fill-hover'],
      ['on-danger', 'danger-fill'],
      ['on-danger', 'danger-fill-hover'],
      ['text', 'match'],
    ]) {
      expect(contrast(text, background), `${text} on ${background}`).toBeGreaterThanOrEqual(
        minimumTextContrast,
      );
    }
  });

  it('have controls that can be noticed', () => {
    for (const background of ['background', 'panel', 'raised']) {
      for (const control of ['control-border', 'accent']) {
        expect(contrast(control, background), `${control} on ${background}`).toBeGreaterThanOrEqual(
          3,
        );
      }
    }
  });
});
