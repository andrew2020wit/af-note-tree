import * as fs from 'node:fs/promises';
import * as path from 'node:path';

import { createPng } from '../src/main/backgrounds/testing/test-pictures.ts';

export interface DemoNote {
  id: string;
  name: string;
  text: string;
  children?: DemoNote[];
}

export interface DemoBook {
  id: string;
  name: string;
  notes: DemoNote[];
}

export const travelBookId = 'book0001';
export const tripNoteId = 'trip0001';

/** Every book is written by the recording script, so nothing here comes from a real library. */
export const demoBooks: readonly DemoBook[] = [
  {
    id: 'book0002',
    name: 'Cooking',
    notes: [
      {
        id: 'cook0001',
        name: 'Recipes',
        text: 'Tried and liked\nMust not take more than an hour\n',
        children: [
          {
            id: 'cook0002',
            name: 'Tomato soup',
            text: `Ingredients
\tRipe tomatoes, 1 kg
\tOnion and two cloves of garlic
\tOlive oil, 3 spoons
\tFresh basil
Steps
\tBake the vegetables for 40 minutes
\tBlend them with hot water
\tAdd basil and salt
`,
          },
          {
            id: 'cook0003',
            name: 'Flat bread',
            text: `Ingredients
\tFlour, 500 g
\tWarm water, 300 ml
\tOlive oil, 2 spoons
\tDry yeast and salt
Steps
\tMix and leave for an hour
\tBake for 15 minutes in a very hot oven
`,
          },
        ],
      },
      { id: 'cook0004', name: 'Shopping list', text: 'Tomatoes\nBasil\nFlour\nCoffee\n' },
    ],
  },
  {
    id: travelBookId,
    name: 'Travel',
    notes: [
      {
        id: tripNoteId,
        name: 'Trip to Lisbon',
        text: `Before the trip
\tCheck passports
\tBook the flights
\t\tMorning flight there
\t\tEvening flight back
\tFind a hotel
\t\tNear the river
\t\tBreakfast included
Places to see
\tBelém Tower
\t\tOpens at 9:30, closed on Mondays
\t\tBuy tickets online
\tTram 28
\t\tBest early in the morning
\tSão Jorge Castle
\t\tCome for the sunset
Food to try
\tCustard tarts
\tGrilled sardines
\tBread with olive oil
Things to pack
\tComfortable shoes
\tLight jacket
\tCamera and charger
`,
      },
      {
        id: 'trip0002',
        name: 'Useful phrases',
        text: 'Bom dia: good morning\nObrigado: thank you\n',
      },
      { id: 'trip0003', name: 'Someday', text: 'Iceland\nJapan in April\n' },
    ],
  },
  {
    id: 'book0003',
    name: 'Work',
    notes: [
      {
        id: 'work0001',
        name: 'Website',
        text: `Next release
\tNew start page
\tFaster search
Ideas
\tDark theme
\tKeyboard shortcuts
`,
      },
      { id: 'work0002', name: 'Meeting notes', text: 'Monday\n\tAgree on the plan\n' },
    ],
  },
];

/** The first start: these lines are typed in the video. */
export const typedNote = {
  bookName: 'Travel',
  noteName: 'Trip to Lisbon',
  firstLine: 'Before the trip',
  nestedLines: ['Book the flights', 'Find a hotel', 'Check passports'],
  secondLine: 'Places to see',
  lastLine: 'Tram 28',
};

export async function writeDemoLibrary(libraryPath: string): Promise<void> {
  for (const demoBook of demoBooks) {
    const dataFolderPath = path.join(libraryPath, demoBook.id, 'data');
    await fs.mkdir(dataFolderPath, { recursive: true });

    const storeNote = async ({ id, name, text, children }: DemoNote): Promise<object> => {
      await fs.writeFile(path.join(dataFolderPath, `${id}.txt`), text);

      return children
        ? { id, name, children: await Promise.all(children.map(storeNote)) }
        : { id, name };
    };

    const book = {
      formatVersion: 1,
      name: demoBook.name,
      notes: await Promise.all(demoBook.notes.map(storeNote)),
    };
    await fs.writeFile(
      path.join(libraryPath, demoBook.id, 'book.json'),
      JSON.stringify(book, null, 2),
    );
  }
}

/** A tile of warm paper. Drawn here, so the video has no pictures of other people. */
export function createPaperPicture(): Buffer {
  const size = 256;
  const layers = [
    { cellCount: 4, strength: 5 },
    { cellCount: 16, strength: 5 },
    { cellCount: 128, strength: 9 },
  ];
  const [red, green, blue] = [244, 236, 217];

  return createPng(size, size, (x, y) => {
    let shade = 0;

    for (const { cellCount, strength } of layers) {
      shade +=
        (getSmoothNoise((x / size) * cellCount, (y / size) * cellCount, cellCount) - 0.5) *
        strength;
    }

    return [Math.round(red + shade), Math.round(green + shade), Math.round(blue + shade), 255];
  });
}

/** From 0 to 1. Repeats after `period`, so the edges of the tile are not visible. */
function getSmoothNoise(x: number, y: number, period: number): number {
  const left = Math.floor(x);
  const top = Math.floor(y);
  const horizontalPart = smooth(x - left);
  const verticalPart = smooth(y - top);
  const getValue = (column: number, row: number): number =>
    getPseudoRandom((column % period) + (row % period) * period + period * 10_000);
  const upper = mix(getValue(left, top), getValue(left + 1, top), horizontalPart);
  const lower = mix(getValue(left, top + 1), getValue(left + 1, top + 1), horizontalPart);

  return mix(upper, lower, verticalPart);
}

/** The same number for the same seed: every recording must look the same. */
function getPseudoRandom(seed: number): number {
  const value = Math.sin(seed * 12.9898) * 43_758.5453;

  return value - Math.floor(value);
}

function smooth(part: number): number {
  return part * part * (3 - 2 * part);
}

function mix(from: number, to: number, part: number): number {
  return from + (to - from) * part;
}
