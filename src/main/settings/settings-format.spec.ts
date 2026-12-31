import { describe, expect, it } from 'vitest';

import {
  defaultLocalState,
  defaultNoteColors,
  defaultSettings,
  type Settings,
} from '../../shared/settings';
import { parseLocalState, parseSettings } from './settings-format';

describe('parseSettings', () => {
  it.each([undefined, null, 'text', 5, [], {}])('returns the defaults for %j', (value) => {
    expect(parseSettings(value)).toEqual(defaultSettings);
  });

  it('keeps valid values', () => {
    const settings: Settings = {
      libraryPath: 'C:\\Notes',
      appearance: 'dark',
      lightColors: { text: '#1a2B3c', background: '#fffff0', cursor: '#ff0000' },
      darkColors: { text: null, background: '#000000', cursor: null },
      lightPicture: null,
      darkPicture: {
        fileName: '0123456789abcdef0123456789abcdef.webp',
        originalName: 'Папір.webp',
        averageColor: '#1a2b3c80',
      },
      lightPictureStrength: 100,
      darkPictureStrength: 35,
      fontFamily: 'Georgia',
      fontSize: 18,
      cursorThickness: 3,
      childIndent: 32,
      autosaveDelayMilliseconds: 2000,
      isFocusModeEnabled: true,
      isLanguageMarkerEnabled: false,
      languageMarkerSeconds: 10,
      isWordCompletionEnabled: false,
      insertedText: ' — ',
    };

    expect(parseSettings(settings)).toEqual(settings);
  });

  it('replaces only the invalid values and drops unknown fields', () => {
    const value = {
      libraryPath: '  ',
      appearance: 'sepia',
      lightColors: { text: 'red; background: url(x)', background: '#fffff0' },
      darkColors: '#000000',
      fontSize: '18',
      cursorThickness: null,
      childIndent: 40,
      isFocusModeEnabled: 1,
      isLanguageMarkerEnabled: 'no',
      languageMarkerSeconds: '10',
      isWordCompletionEnabled: 'yes',
      insertedText: 'two\nlines',
      unknownField: true,
    };

    expect(parseSettings(value)).toEqual({
      ...defaultSettings,
      lightColors: { ...defaultNoteColors, background: '#fffff0' },
      childIndent: 40,
    });
  });

  it('brings numbers into their limits', () => {
    expect(parseSettings({ fontSize: 1000, autosaveDelayMilliseconds: 0 })).toMatchObject({
      fontSize: 40,
      autosaveDelayMilliseconds: 500,
    });
  });

  it.each(['', ' '])('keeps the inserted text %j', (insertedText) => {
    expect(parseSettings({ insertedText }).insertedText).toBe(insertedText);
  });

  it('reads the settings of version 1.3.0, which have no pictures', () => {
    const { lightPicture, darkPicture, lightPictureStrength, darkPictureStrength, ...oldSettings } =
      { ...defaultSettings, libraryPath: 'C:\\Notes', fontSize: 18 };

    expect(parseSettings(oldSettings)).toEqual({
      ...oldSettings,
      lightPicture,
      darkPicture,
      lightPictureStrength,
      darkPictureStrength,
    });
  });

  it.each([
    { fileName: '../../secret.png' },
    { fileName: 'paper.png' },
    { originalName: 5 },
    { averageColor: 'red' },
    { averageColor: undefined },
  ])('drops a picture with %j', (changes) => {
    const picture = {
      fileName: '0123456789abcdef0123456789abcdef.png',
      originalName: 'paper.png',
      averageColor: '#1a2b3c80',
    };

    expect(parseSettings({ lightPicture: picture }).lightPicture).toEqual(picture);
    expect(parseSettings({ lightPicture: { ...picture, ...changes } }).lightPicture).toBeNull();
  });

  it('has defaults that are valid themselves', () => {
    expect(parseSettings(defaultSettings)).toEqual(defaultSettings);
    expect(parseLocalState(defaultLocalState)).toEqual(defaultLocalState);
  });
});

describe('parseLocalState', () => {
  it('keeps valid values', () => {
    const localState = {
      lastOpenedNote: { bookId: 'book0001', noteId: 'note0001' },
      tabs: [
        { note: { bookId: 'book0001', noteId: 'note0002' }, isTemporary: false },
        { note: { bookId: 'book0001', noteId: 'note0001' }, isTemporary: true },
      ],
      leftPanelWidth: 420,
      expandedItemKeys: ['book0001', 'book0001/note0001'],
      activeNodeIndexes: { 'book0001/note0001': 12 },
      window: { width: 900, height: 700, position: { x: -1200, y: 40 }, isMaximized: true },
    };

    expect(parseLocalState(localState)).toEqual(localState);
  });

  it('reads the state of version 1.0.0, which has no tabs', () => {
    const { tabs, ...oldState } = {
      ...defaultLocalState,
      lastOpenedNote: { bookId: 'book0001', noteId: 'note0001' },
    };

    expect(parseLocalState(oldState)).toEqual({ ...oldState, tabs });
  });

  it('keeps one tab for a note and one temporary tab', () => {
    const createTab = (noteId: string, isTemporary: unknown): object => ({
      note: { bookId: 'book0001', noteId },
      isTemporary,
    });
    const tabs = [
      createTab('note0001', false),
      createTab('note0002', true),
      createTab('note0001', true),
      createTab('note0003', true),
      createTab('../../secret', false),
      createTab('note0004', 'yes'),
      null,
    ];

    expect(parseLocalState({ tabs }).tabs).toEqual([
      createTab('note0001', false),
      createTab('note0002', true),
      createTab('note0004', false),
    ]);
    expect(parseLocalState({ tabs: 'none' }).tabs).toEqual([]);
  });

  it('replaces invalid parts of nested values', () => {
    const value = {
      lastOpenedNote: { bookId: '../secret', noteId: 'note0001' },
      expandedItemKeys: ['book0001', 5, null],
      activeNodeIndexes: { first: 3, second: -1, third: '4', fourth: 1.5 },
      window: { width: 900, height: 'tall', position: { x: 1 } },
    };

    expect(parseLocalState(value)).toEqual({
      ...defaultLocalState,
      expandedItemKeys: ['book0001'],
      activeNodeIndexes: { first: 3 },
      window: { ...defaultLocalState.window, width: 900 },
    });
  });
});
