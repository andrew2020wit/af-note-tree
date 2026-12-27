/** What is shown under the application at one moment. A line that is too long for one row is wrapped. */
export interface Caption {
  chapter: string;
  text: string;
}

export interface TitleCard {
  title: string;
  lines: string[];
}

/** All words that the video adds to the application. A translation is one more object of this type. */
export interface VideoTexts {
  opening: TitleCard;
  closing: TitleCard;
  captions: Record<CaptionName, Caption>;
  /** Mouse actions in the corner where pressed keys are shown. */
  mouse: { click: string; controlClick: string; drag: string };
}

export type CaptionName =
  | 'chooseLibrary'
  | 'createBook'
  | 'createNote'
  | 'typeLines'
  | 'nestLines'
  | 'raiseLine'
  | 'selectLine'
  | 'dragLine'
  | 'undo'
  | 'filledLibrary'
  | 'nestedNotes'
  | 'longNote'
  | 'focusMode'
  | 'focusModeMove'
  | 'focusModeOff'
  | 'openTabs'
  | 'switchTabs'
  | 'search'
  | 'searchResult'
  | 'autosave'
  | 'fullSave'
  | 'plainFiles'
  | 'settings'
  | 'picture'
  | 'darkAppearance'
  | 'closeSettings';

const english: VideoTexts = {
  opening: {
    title: 'AF Note Tree',
    lines: ['Text notes organized as a tree,', 'where each note is a tree too'],
  },
  closing: {
    title: 'AF Note Tree',
    lines: ['Free and open source, for Windows', 'github.com/andrew2020wit/af-note-tree'],
  },
  captions: {
    chooseLibrary: {
      chapter: 'First start',
      text: 'Choose a folder for your library. An empty one is the best choice.',
    },
    createBook: {
      chapter: 'Books and notes',
      text: 'Notes are kept in books. Create a book and type its name.',
    },
    createNote: {
      chapter: 'Books and notes',
      text: 'Ctrl+N adds a note. Enter after its name takes you straight to the text.',
    },
    typeLines: {
      chapter: 'Editing',
      text: 'A note is a tree of lines. Enter starts the next line.',
    },
    nestLines: {
      chapter: 'Editing',
      text: 'Tab nests a line under the one above it.',
    },
    raiseLine: {
      chapter: 'Editing',
      text: 'Shift+Tab moves it one level back up.',
    },
    selectLine: {
      chapter: 'Moving',
      text: 'Shift with the arrow keys selects whole lines.',
    },
    dragLine: {
      chapter: 'Moving',
      text: 'Drag the selection to a new place. A mark shows where it will go.',
    },
    undo: {
      chapter: 'Moving',
      text: 'Ctrl+Z takes any change back, and Ctrl+Y repeats it.',
    },
    filledLibrary: {
      chapter: 'Books and notes',
      text: 'Some time later, the library has several books.',
    },
    nestedNotes: {
      chapter: 'Books and notes',
      text: 'Notes can be nested inside each other too.',
    },
    longNote: {
      chapter: 'Focus mode',
      text: 'When a note grows, it is easy to get lost in it.',
    },
    focusMode: {
      chapter: 'Focus mode',
      text: 'F8 leaves only the lines around the active one.',
    },
    focusModeMove: {
      chapter: 'Focus mode',
      text: 'Go to another line, and its branch opens. A ring marks hidden lines.',
    },
    focusModeOff: {
      chapter: 'Focus mode',
      text: 'F8 again shows the whole note.',
    },
    openTabs: {
      chapter: 'Tabs',
      text: 'Click a note with Ctrl to keep it in its own tab.',
    },
    switchTabs: {
      chapter: 'Tabs',
      text: 'Ctrl+Tab goes through the tabs. Each one remembers your place.',
    },
    search: {
      chapter: 'Search',
      text: 'Ctrl+F searches the names and the text of all notes at once.',
    },
    searchResult: {
      chapter: 'Search',
      text: 'Enter opens the note with the found text selected.',
    },
    autosave: {
      chapter: 'Saving',
      text: 'Text is written to disk by itself. A dot marks what is not in the history yet.',
    },
    fullSave: {
      chapter: 'Saving',
      text: 'Ctrl+S adds the changes of the whole library to its git history.',
    },
    plainFiles: {
      chapter: 'Saving',
      text: 'Notes are plain text files on your computer. The application sends them nowhere.',
    },
    settings: {
      chapter: 'Settings',
      text: 'Settings open next to the note, and every change is visible at once.',
    },
    picture: {
      chapter: 'Settings',
      text: 'Put a picture under the text, for example a paper texture.',
    },
    darkAppearance: {
      chapter: 'Settings',
      text: 'The dark appearance has its own colors and its own picture.',
    },
    closeSettings: {
      chapter: 'Settings',
      text: 'Esc closes the settings, and you are back in your text.',
    },
  },
  mouse: { click: 'Click', controlClick: 'Ctrl + Click', drag: 'Drag' },
};

export const textsByLanguage: Record<string, VideoTexts> = { en: english };
