import type { NoteColors } from './settings';

export type Appearance = 'light' | 'dark';

/** Behind the note and before the page is drawn. The same as `--color-background` in CSS. */
export const windowBackgrounds: Record<Appearance, string> = {
  light: '#ffffff',
  dark: '#1b1e1f',
};

interface InkColors {
  text: string;
  cursor: string;
}

/** The same as `--color-text` and `--color-accent` in CSS. */
const inkColors: Record<Appearance, InkColors> = {
  light: { text: '#1c2324', cursor: '#0c6470' },
  dark: { text: '#dfe5e5', cursor: '#74c2cd' },
};

const strongestInks: Record<Appearance, string> = { light: '#000000', dark: '#ffffff' };

/** What WCAG AA requires for text, and for other things that must be noticed. */
export const minimumTextContrast = 4.5;
export const minimumCursorContrast = 3;

/** What a background picture does to the colors under the text. */
export interface PictureTint {
  /** In the form `#rrggbbaa`. */
  color: string;
  /** In percent. */
  strength: number;
}

export interface ResolvedNoteColors {
  /** Of the note itself. A dark background needs light text in any appearance. */
  scheme: Appearance;
  text: string;
  background: string;
  /** The background together with the picture, on average. The contrast is counted with it. */
  surface: string;
  cursor: string;
  link: string;
}

/**
 * Colors that the note really gets. Those chosen by the user are never changed. The others are
 * chosen so that they stay readable on the background.
 */
export function resolveNoteColors(
  appearance: Appearance,
  { text, background, cursor }: NoteColors,
  pictureTint: PictureTint | null = null,
): ResolvedNoteColors {
  const noteBackground = background ?? windowBackgrounds[appearance];
  const surface = pictureTint ? blend(noteBackground, pictureTint) : noteBackground;
  const scheme = findScheme(surface, appearance);
  const ink = inkColors[scheme];
  const noteText =
    text ??
    (getContrast(ink.text, surface) >= minimumTextContrast ? ink.text : strongestInks[scheme]);

  return {
    scheme,
    text: noteText,
    background: noteBackground,
    surface,
    cursor:
      cursor ?? (getContrast(ink.cursor, surface) >= minimumCursorContrast ? ink.cursor : noteText),
    // Links are also underlined, so they do not need a color of their own.
    link: getContrast(ink.cursor, surface) >= minimumTextContrast ? ink.cursor : noteText,
  };
}

/** For which part of a picture, from 0 to 1, the text on it has too little contrast. */
export function findUnreadableShare(
  { text, background }: ResolvedNoteColors,
  partColors: readonly string[],
  strength: number,
): number {
  const unreadableColors = partColors.filter(
    (color) => getContrast(text, blend(background, { color, strength })) < minimumTextContrast,
  );

  return unreadableColors.length / partColors.length;
}

/** Contrast ratio of WCAG, from 1 to 21. Expects colors like `#rrggbb`. */
export function getContrast(firstColor: string, secondColor: string): number {
  const luminances = [getLuminance(firstColor), getLuminance(secondColor)];

  return (Math.max(...luminances) + 0.05) / (Math.min(...luminances) + 0.05);
}

/** Dark or light text, whichever is easier to read on the background. */
function findScheme(background: string, appearance: Appearance): Appearance {
  if (background === windowBackgrounds[appearance]) {
    return appearance;
  }

  const lightContrast = getContrast(strongestInks.light, background);
  const darkContrast = getContrast(strongestInks.dark, background);

  return lightContrast >= darkContrast ? 'light' : 'dark';
}

function blend(background: string, { color, strength }: PictureTint): string {
  const [red = 0, green = 0, blue = 0, opacity = 0] = readChannels(color);
  const share = (opacity * strength) / 100;
  const channels = readChannels(background).map((channel, i) => {
    const pictureChannel = [red, green, blue][i] ?? 0;

    return Math.round((channel * (1 - share) + pictureChannel * share) * 255);
  });

  return `#${channels.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
}

/** From 0 to 1. A color like `#rrggbbaa` has the fourth one. */
function readChannels(color: string): number[] {
  return (color.match(/[0-9a-f]{2}/gi) ?? []).map((digits) => parseInt(digits, 16) / 255);
}

function getLuminance(color: string): number {
  const [red = 0, green = 0, blue = 0] = readChannels(color).map((channel) => {
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });

  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}
