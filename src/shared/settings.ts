import type { PictureCopy } from './background-picture';

export const appearanceSettings = ['system', 'light', 'dark'] as const;

/** `system` follows Windows. */
export type AppearanceSetting = (typeof appearanceSettings)[number];

/**
 * Colors of the note, in the form `#rrggbb`. `null` means the default, which is chosen so that
 * it is readable next to the other colors.
 */
export interface NoteColors {
  text: string | null;
  background: string | null;
  cursor: string | null;
}

/** A picture that is repeated behind the text of the note, on top of the background color. */
export interface BackgroundPicture extends PictureCopy {
  /** Of all pixels, in the form `#rrggbbaa`. Tells how readable the text is on the picture. */
  averageColor: string;
}

/** User settings. `null` means the default of the application. */
export interface Settings {
  libraryPath: string | null;
  appearance: AppearanceSetting;
  /** Each appearance has its own colors, because the same ones rarely suit both. */
  lightColors: NoteColors;
  darkColors: NoteColors;
  lightPicture: BackgroundPicture | null;
  darkPicture: BackgroundPicture | null;
  /** In percent. A weaker picture lets the background color through. */
  lightPictureStrength: number;
  darkPictureStrength: number;
  /** Name of an installed font, or a list of names like in CSS. */
  fontFamily: string | null;
  /** In pixels. */
  fontSize: number;
  /** In pixels. */
  cursorThickness: number;
  /** Indent of a child node relative to its parent, in pixels. */
  childIndent: number;
  autosaveDelayMilliseconds: number;
  isFocusModeEnabled: boolean;
  /** Shows the language of the keyboard next to the cursor when the user is not typing. */
  isLanguageMarkerEnabled: boolean;
  /** How much time passes after the last typing before the marker appears. */
  languageMarkerSeconds: number;
  /** Suggests the rest of the word that is being typed, from the words of the book. */
  isWordCompletionEnabled: boolean;
  /** Shift+Tab puts this line at the cursor. When it is empty, nothing is inserted. */
  insertedText: string;
}

export const defaultNoteColors: NoteColors = { text: null, background: null, cursor: null };

export const defaultSettings: Settings = {
  libraryPath: null,
  appearance: 'system',
  lightColors: defaultNoteColors,
  darkColors: defaultNoteColors,
  lightPicture: null,
  darkPicture: null,
  lightPictureStrength: 100,
  darkPictureStrength: 100,
  fontFamily: null,
  fontSize: 15,
  cursorThickness: 2,
  childIndent: 24,
  autosaveDelayMilliseconds: 1500,
  isFocusModeEnabled: false,
  isLanguageMarkerEnabled: true,
  languageMarkerSeconds: 3,
  isWordCompletionEnabled: true,
  insertedText: ' => ',
};

export interface NumberLimits {
  minimum: number;
  maximum: number;
}

const pictureStrengthLimits: NumberLimits = { minimum: 1, maximum: 100 };

export const settingLimits = {
  lightPictureStrength: pictureStrengthLimits,
  darkPictureStrength: pictureStrengthLimits,
  fontSize: { minimum: 8, maximum: 40 },
  cursorThickness: { minimum: 1, maximum: 10 },
  childIndent: { minimum: 8, maximum: 80 },
  autosaveDelayMilliseconds: { minimum: 500, maximum: 10_000 },
  languageMarkerSeconds: { minimum: 1, maximum: 60 },
} satisfies Partial<Record<keyof Settings, NumberLimits>>;

export interface LoadedSettings {
  settings: Settings;
  /** Copy of a settings file that could not be read. The defaults are used instead of it. */
  damagedFilePath: string | null;
}

export interface NoteReference {
  bookId: string;
  noteId: string;
}

/** A note in the strip above the main area. */
export interface NoteTab {
  note: NoteReference;
  /** Shows what is selected in the tree: the next note takes its place. There is one at most. */
  isTemporary: boolean;
}

export interface WindowState {
  width: number;
  height: number;
  /** `null` places the window in the center of the screen. */
  position: { x: number; y: number } | null;
  isMaximized: boolean;
}

/** What the application remembers between restarts, besides the settings. */
export interface LocalState {
  lastOpenedNote: NoteReference | null;
  /** In display order. Every note has one tab at most. */
  tabs: NoteTab[];
  /** In pixels. */
  leftPanelWidth: number;
  /** Expanded books and notes of the left panel, see `getTreeItemKey`. */
  expandedItemKeys: string[];
  /** Last active node of each note, by `getTreeItemKey`. May be outdated. */
  activeNodeIndexes: Record<string, number>;
  /** Maintained by the main process. */
  window: WindowState;
}

export type LocalStateChanges = Partial<Omit<LocalState, 'window'>>;

export const defaultLocalState: LocalState = {
  lastOpenedNote: null,
  tabs: [],
  leftPanelWidth: 300,
  expandedItemKeys: [],
  activeNodeIndexes: {},
  window: { width: 1200, height: 800, position: null, isMaximized: false },
};

export const leftPanelWidthLimits: NumberLimits = { minimum: 220, maximum: 800 };

/** Note ids are unique only within a book, for example after a book folder is copied. */
export function getTreeItemKey(bookId: string, noteId: string | null): string {
  return noteId === null ? bookId : `${bookId}/${noteId}`;
}
