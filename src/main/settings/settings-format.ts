import { isPictureFileName } from '../../shared/background-picture';
import {
  appearanceSettings,
  type BackgroundPicture,
  defaultLocalState,
  defaultNoteColors,
  defaultSettings,
  getTreeItemKey,
  leftPanelWidthLimits,
  type LocalState,
  type NoteColors,
  type NoteReference,
  type NoteTab,
  type NumberLimits,
  settingLimits,
  type Settings,
  type WindowState,
} from '../../shared/settings';
import { isIdentifier } from '../library/identifiers';

/** Returns undefined for an invalid value: the default is used instead. */
type FieldParser<Value> = (value: unknown) => Value | undefined;
type FieldParsers<Content> = { [Name in keyof Content]: FieldParser<Content[Name]> };

const minimumWindowSize = 200;
const maximumWindowSize = 20_000;

const noteColorParsers: FieldParsers<NoteColors> = {
  text: nullable(parseColor),
  background: nullable(parseColor),
  cursor: nullable(parseColor),
};

const settingParsers: FieldParsers<Settings> = {
  libraryPath: nullable(parseText),
  appearance: (value) => appearanceSettings.find((appearance) => appearance === value),
  lightColors: parseNoteColors,
  darkColors: parseNoteColors,
  lightPicture: nullable(parseBackgroundPicture),
  darkPicture: nullable(parseBackgroundPicture),
  lightPictureStrength: numberWithin(settingLimits.lightPictureStrength),
  darkPictureStrength: numberWithin(settingLimits.darkPictureStrength),
  fontFamily: nullable(parseText),
  fontSize: numberWithin(settingLimits.fontSize),
  cursorThickness: numberWithin(settingLimits.cursorThickness),
  childIndent: numberWithin(settingLimits.childIndent),
  autosaveDelayMilliseconds: numberWithin(settingLimits.autosaveDelayMilliseconds),
  isFocusModeEnabled: parseBoolean,
  isLanguageMarkerEnabled: parseBoolean,
  languageMarkerSeconds: numberWithin(settingLimits.languageMarkerSeconds),
  isWordCompletionEnabled: parseBoolean,
  insertedText: parseLine,
};

const windowStateParsers: FieldParsers<WindowState> = {
  width: numberWithin({ minimum: minimumWindowSize, maximum: maximumWindowSize }),
  height: numberWithin({ minimum: minimumWindowSize, maximum: maximumWindowSize }),
  position: nullable(parseWindowPosition),
  isMaximized: parseBoolean,
};

const localStateParsers: FieldParsers<LocalState> = {
  lastOpenedNote: nullable(parseNoteReference),
  tabs: parseTabs,
  leftPanelWidth: numberWithin(leftPanelWidthLimits),
  expandedItemKeys: parseTextList,
  activeNodeIndexes: parseIndexes,
  window: (value) => parseFields(value, windowStateParsers, defaultLocalState.window),
};

/** Accepts any value. Fields that are missing or invalid get their defaults. */
export function parseSettings(value: unknown): Settings {
  return parseFields(value, settingParsers, defaultSettings);
}

/** Accepts any value. Fields that are missing or invalid get their defaults. */
export function parseLocalState(value: unknown): LocalState {
  return parseFields(value, localStateParsers, defaultLocalState);
}

function parseFields<Content extends object>(
  value: unknown,
  fieldParsers: FieldParsers<Content>,
  defaults: Content,
): Content {
  const fields = isRecord(value) ? value : {};
  const content = { ...defaults };

  for (const name of Object.keys(fieldParsers) as (keyof Content & string)[]) {
    const parsedValue = fieldParsers[name](fields[name]);

    if (parsedValue !== undefined) {
      content[name] = parsedValue;
    }
  }

  return content;
}

function nullable<Value>(parseValue: FieldParser<Value>): FieldParser<Value | null> {
  return (value) => (value === null ? null : parseValue(value));
}

function numberWithin({ minimum, maximum }: NumberLimits): FieldParser<number> {
  return (value) =>
    typeof value === 'number' && Number.isFinite(value)
      ? Math.min(Math.max(value, minimum), maximum)
      : undefined;
}

function parseBoolean(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

function parseText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
}

/** Unlike other texts, it may be empty or have only spaces. */
function parseLine(value: unknown): string | undefined {
  return typeof value === 'string' && !/[\r\n]/.test(value) ? value : undefined;
}

function parseTextList(value: unknown): string[] | undefined {
  return Array.isArray(value) ? value.filter((item) => typeof item === 'string') : undefined;
}

function parseIndexes(value: unknown): Record<string, number> | undefined {
  return isRecord(value)
    ? Object.fromEntries(Object.entries(value).filter((entry) => isIndexEntry(entry)))
    : undefined;
}

function isIndexEntry(entry: [string, unknown]): entry is [string, number] {
  return Number.isSafeInteger(entry[1]) && (entry[1] as number) >= 0;
}

function parseNoteColors(value: unknown): NoteColors {
  return parseFields(value, noteColorParsers, defaultNoteColors);
}

function parseColor(value: unknown): string | undefined {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : undefined;
}

function parseBackgroundPicture(value: unknown): BackgroundPicture | undefined {
  if (!isRecord(value)) {
    return undefined;
  }

  const { fileName, originalName, averageColor } = value;

  return isPictureFileName(fileName) &&
    typeof originalName === 'string' &&
    typeof averageColor === 'string' &&
    /^#[0-9a-f]{8}$/i.test(averageColor)
    ? { fileName, originalName, averageColor }
    : undefined;
}

function parseNoteReference(value: unknown): NoteReference | undefined {
  if (!isRecord(value)) {
    return undefined;
  }

  const { bookId, noteId } = value;

  return isIdentifier(bookId) && isIdentifier(noteId) ? { bookId, noteId } : undefined;
}

/** Drops the second tab of a note and the second temporary one. */
function parseTabs(value: unknown): NoteTab[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }

  const tabs = new Map<string, NoteTab>();
  let hasTemporaryTab = false;

  for (const item of value) {
    const note = isRecord(item) ? parseNoteReference(item['note']) : undefined;
    const isTemporary = isRecord(item) && item['isTemporary'] === true;
    const key = note && getTreeItemKey(note.bookId, note.noteId);

    if (key && !tabs.has(key) && !(isTemporary && hasTemporaryTab)) {
      tabs.set(key, { note, isTemporary });
      hasTemporaryTab ||= isTemporary;
    }
  }

  return [...tabs.values()];
}

function parseWindowPosition(value: unknown): WindowState['position'] | undefined {
  if (!isRecord(value)) {
    return undefined;
  }

  const { x, y } = value;

  return Number.isInteger(x) && Number.isInteger(y)
    ? { x: x as number, y: y as number }
    : undefined;
}

function isRecord(value: unknown): value is Partial<Record<string, unknown>> {
  return typeof value === 'object' && value !== null;
}
