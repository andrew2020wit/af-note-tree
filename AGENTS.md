# Instructions for agents

AF Note Tree is a desktop application for text notes organized as a tree.
Stack: Electron, TypeScript, Angular, system git.

**Status:** version 1.9.0. Everything planned for v1 and v2 is done.

## Documents

- [docs/spec.md](docs/spec.md): behavior, data formats, technical decisions. Read the
  relevant sections before changing the application.
- [docs/plan.md](docs/plan.md): finished stages and rules for working on a stage.
- [docs/user-guide.md](docs/user-guide.md): user guide, in English. Its translations are
  [docs/user-guide.uk.md](docs/user-guide.uk.md) (Ukrainian) and
  [docs/user-guide.ru.md](docs/user-guide.ru.md) (Russian).
- [docs/video-guide.mp4](docs/video-guide.mp4): video guide, made by the script in `video`. Every version
  of the file stays in the git history, so replace it only when the project owner asks for it.
- [changelog.md](changelog.md): changes that matter to users, in English. Add them to “Unreleased” in the
  same change. A release gives this section its version and date.
- [readme.md](readme.md): index of the documentation. Keep details out of it.

## Code layout

- `src/core`: editor core (tree model, commands, undo, note file format). A note is a flat
  list of nodes with depth. Commands are pure functions run through `NoteEditor`.
  `formatted-text.ts` has text with ranges of bold characters and links, `markup.ts` reads and writes its
  tags.
  The text of a node never has tags, so offsets are the same everywhere.
- `src/main`: Electron main process (window, files, git, settings). `library/` works with
  library files and git, `settings/` with settings files. Both do not depend on Electron.
  `window-closing.ts` keeps the window open until its page has written all notes.
  `backgrounds/` copies pictures for the background of notes, checks their format and removes old
  copies. `renderer-protocol.ts` gives the page its files and these copies.
  `keyboard-language/` finds the language of the keyboard: `KeyboardLanguage` tells it to the page,
  `WindowsKeyboardLanguage` gets it from Windows. Its failures must never get out of this folder.
- `src/preload`: IPC bridge exposed to the renderer.
- `src/renderer`: Angular application. State is in services with signals (`LibraryState`,
  `NoteTreeState`, `OpenNotes`, `SettingsState`), apart from components. `note-editor/` has the
  editor: the browser edits only the text of the active node, core commands do the rest.
  `NoteEditorView` handles events, `editor-shortcuts.ts` maps keys to commands,
  `CursorNavigation` moves the cursor by lines on the screen, `NoteLayout` places the cursor,
  scrolls, and hides nodes for focus mode. Every node keeps its element. `MouseSelection` selects,
  `SelectionDrag` moves the selection, `ShownPlaces` remembers where every note was scrolled to.
  `TypingPause` tells when to show the marker of the keyboard language, and `NoteLayout` places it.
  `tabs/` has the strip: `NoteTabs` keeps the tabs, `TabItems` their names and marks. The selected
  note of `NoteTreeState` is the only source of the current tab. `dragging/` is shared by drags.
  `word-completion/` has `BookWords`: it counts the words of the current book in the background. What to
  suggest is decided by `WordVocabulary` of the core. `NoteEditorView` shows it, `NoteLayout` places it.
  `note-links/` has links between notes: `NoteLinks` opens them and keeps the choice of a note,
  `NoteChooser` is its window.
  `search/` has the search: `note-search.ts` scans texts, `LibrarySearch` keeps the state.
  `saving/` writes notes (`NoteWriter`), commits (`FullSave`), finds and resolves conflicts, and
  tracks unsaved notes. `closing/` is the part of closing the window that talks to the user.
  `settings/` has the state and the panel of settings, `appearance/` how notes look with them:
  `NoteAppearance` has the colors and the layers of the picture, `PictureLoader` loads pictures
  before they are shown.
  `library/library-change.ts` opens another library while one is open.
  Common styles and all colors are in `styles.css`. The note has its own colors, see
  `src/shared/note-colors.ts`.
- `src/shared`: IPC types and channel names, settings with defaults, and code that both the
  main process and the renderer use.
- `scripts`: build and development scripts, run directly by Node.js. `build-icon.ts` is run by
  Electron.
- `e2e`: end-to-end tests of the packaged application with Playwright. `application.ts` starts it
  with temporary folders and its own git configuration.
- `video`: script that records the video guide with the packaged application, see
  [video/scenario.md](video/scenario.md). All words of the video are in `texts.ts`, apart from the scenes.
- `build`: sources of the icon and the icon itself, for electron-builder. `installer.nsh` changes the
  installer for Windows. The configuration itself is in `electron-builder.ts`.
- `.github/workflows/release.yml`: builds and publishes a release on GitHub, for Windows, Linux and
  macOS.

## Commands

- `npm start`: run in development mode. Restart it after changes in `main` or `preload`.
  `npm start -- --user-data-dir=<folder>` uses other settings and another last library.
- `npm run check`: type checks, linter, formatting and all tests. Run it before a commit.
- `npm run format`: fix formatting.
- `npm run test:e2e`: package the application and run the end-to-end tests. Windows of the
  application appear on the screen meanwhile. `npx playwright test <file>` runs them again
  without packaging.
- `npm run package`: build the installers for the current system into `release/`. `npm run package:folder` makes
  only the folder with the program.
- `npm run record:video`: record the video guide into `video/output/`, which git ignores. Needs `ffmpeg`
  and a program made by `npm run package:folder`. Windows of the application appear meanwhile.
- `npm run build:icon`: make `build/icon.ico` and `build/icon.png` after a change of its sources.

## Releases

A pushed tag `v<version>` starts the workflow `release.yml`. It runs all checks and end-to-end tests,
builds the installers and publishes a GitHub release with them. The tag must match the version in
`package.json`. A manual run builds the installers without a release, to test the workflow. Push a tag
only when the project owner asks for a release.

## Working rules

- The spec is the source of truth. If a request contradicts it, point that out, and
  update the spec together with the code.
- Do not implement items from "Open questions" in the spec without a decision from
  the project owner. Once decided, move the item into the relevant section.
- Do not build features that the spec marks as later, or a stage of the plan ahead of its turn.
- When visible behavior changes, update the user guide in the same change: first the English version,
  then every translation from it.
- Ask before adding a runtime dependency. Few dependencies is a project goal.

## Technical principles

- Never risk user data. Write files as described in "Reliable writes" in the spec,
  and cover storage and saving with tests, including failures.
- Any change of the library format (folders, `book.json`, note files) must come with a migration of
  existing user libraries to the new format. Increase `formatVersion`, keep reading every earlier
  version, and never lose data if the migration is interrupted. Test it on libraries of each earlier
  version, and describe the change in the spec.
- Text of notes, files and the clipboard is never read as HTML, see “Protection from code in notes” in the
  spec. The page gets it only through `writeText` or a text binding. ESLint and Trusted Types enforce this.
  The only address in a note is the id of another note of the book. Never make a URL or a path of it.
- Keep the editor core free of Angular, Electron and DOM imports, so it can be tested
  on its own. ESLint and `tsconfig.core.json` enforce this.
- The renderer has no access to Node.js. To add a call to the main process, extend
  `MainProcessMethods` and `ipcChannels` in `src/shared/application-bridge.ts`, then
  implement it in `src/main/main-application-bridge.ts`. The preload script needs no change.
- All packages are `devDependencies`, because the build bundles them. Only a package that
  must ship in `node_modules` belongs in `dependencies`.
- Keep TypeScript on 6.0 until Angular supports a newer version.
- Never test against a real user library or real settings. Use temporary folders.
- Names of files and folders of the application are in lower case without spaces, see “Technology” in the
  spec.
- End-to-end tests wait for a state of the page, never for a fixed time, and use their own data
  for copying and pasting: the clipboard belongs to the user. So does the keyboard layout: never
  switch it, only send the window a message, see `e2e/keyboard-language.spec.ts`.
- The page must never call `window.close()`: the window would close without writing notes. ESLint
  forbids it.

## Interface

- Every color is a variable in `styles.css` with a value for each appearance, made with
  `light-dark()`. `note-colors.spec.ts` checks their contrast (WCAG AA). Inside the note use the
  `--note-…` variables: its background may be chosen by the user.
- A picture may lie behind the text of the note. Check new marks on it, and give them stronger values
  under `:host(.with-picture)` in `note-view.css` when needed. The class `note-surface` paints it, and
  `ScrollPosition` keeps it together with the text.
- Elements that `writeText` makes inside a node do not get the styles of the editor. Their styles are in
  `styles.css`.
- In high contrast mode the browser removes backgrounds. A state that is shown by a background
  needs a color of the system under `@media (forced-colors: active)`.
- `ScrollPosition` and `NoteLayout` keep the text in place in the editor. Do not add
  vertical margins to the children of `.scroll-area`.
- Elements that show another note (`main` and everything inside) take their height from the grid of
  `workspace.css`, not from `100vh`: the strip of tabs takes a part of it.
- After a key that opens something for typing, draw it at once with `ApplicationRef.tick()`.
  Otherwise the next letter gets into the note.
- A dialog that can appear while the user is typing must not have a focused button.
- Everything works with the keyboard, and the focus returns to where the user was.

## Language

- Code, comments, commit messages and documentation: English.
- User guide: English is the source. The Ukrainian and Russian versions are its translations, with the
  same sections in the same order. Never change only a translation, except to fix the translation itself.
