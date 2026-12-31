# Implementation plan

How the application was built, in order. Each stage is done in its own session, directly on the
`main` branch, one stage at a time. Behavior is defined in [spec.md](spec.md); this file
only divides the work.

| Stage | Status |
|---|---|
| Editor core | done |
| Library storage, git, IPC | done |
| 1. Settings, opening a library, book and note tree | done |
| 2. Note editor | done |
| 3. Saving and external changes | done |
| 4. Search and focus mode | done |
| 5. Settings screen and visual design | done |
| 6. Acceptance of v1 | done |
| 7. Tabs and moving text with the mouse (v2) | done |
| 8. Keyboard language marker (v2) | done |
| 9. Background picture (v2) | done |
| 10. Word completion | done |
| 11. Bold text | done |

All stages are done.

## Rules for every stage

- Do only your stage. Leave the application working: `npm start` opens it without errors.
- Follow [AGENTS.md](../AGENTS.md). `npm run check` must pass before each commit, and
  `npm run test:e2e` at the end of the stage. Add the main scenarios of the stage to it.
- Check the result in the real window, not only in tests. Start it with
  `npm start -- --remote-debugging-port=<port>` and control it through the Chrome DevTools
  protocol: real key presses, mouse, screenshots. Look at the screenshots.
- Use temporary folders for libraries and settings, never the user's own. Settings are
  moved with `--user-data-dir=<folder>`.
- If the spec leaves a detail open, choose a sensible behavior, record it in the spec and
  list it in the final report. Ask the project owner only when a mistake would be hard to
  undo or would change the product noticeably.
- At the end update the status table here, the status in `AGENTS.md`, and the user guide
  with its translations.
- The final report says what works, how it was checked, what was decided, and what the next
  stage needs to know.

## 1. Settings, opening a library, book and note tree

- Settings in the main process: a JSON file in the Electron user data folder, written
  atomically. A damaged file must not prevent startup. Typed access through the bridge.
  Contains all v1 settings with defaults, and separately local state such as the last
  opened note and window size.
- The user data folder can be replaced for tests, so that they never touch real settings.
- First start: choosing a library folder, with confirmation for a folder with other files.
  Later starts open the same library. A missing folder is reported with a way to choose
  another one.
- Window layout: left panel with a toolbar and the tree, main area on the right. The
  panel width can be changed.
- Book and note tree: create, rename, delete with confirmation, move, nest, expand and
  collapse, keyboard control. Missing and unreadable notes and books are clearly marked.
- Renderer state of the library (signals), separate from components and ready for unsaved
  text in later stages.
- The main area shows the selected note as read-only text for now.

## 2. Note editor

- Connect `NoteEditor` from `src/core` to the main area. All keys, clipboard, selection and
  undo from the spec, including Up / Down in wrapped lines.
- Our own cursor: no blinking, color and thickness from settings. It must stay exact in
  wrapped text, with different fonts, and at window scale other than 100 %.
- Native text input must keep working: input methods, dead keys, emoji, spell checker off.
- The last active node is remembered for each note between restarts.
- Smooth work with a note of 1000 nodes. Measure key press latency.
- Until stage 3, edited text stays in memory while the application is open.

## 3. Saving and external changes

- Autosave: after a delay, on loss of focus, on closing. The window closes only after the
  text is written, and a failure lets the user stay.
- Full save with Ctrl+S and the toolbar. Clear messages for every git problem.
- Unsaved marks in the tree, correct after a restart.
- Reload after external changes when the window gets focus. Conflicts ask the user which
  version to keep. No version is lost without the user's choice.
- Failure tests: locked file, removed folder, conflict during autosave, closing the window
  during a write.

## 4. Search and focus mode

- Search in the whole library, including unsaved text and note names. Results show the
  context and open the note at the found node. Keyboard control.
- Focus mode in the editor, with a switch. The active node keeps its place on the screen.

## 5. Settings screen and visual design

- Screen for all v1 settings, applied at once.
- Visual design of the whole application: light and dark appearance, typography, spacing,
  states, empty screens, messages. An excellent UI is a mandatory requirement.
- Accessibility: contrast, visible focus, roles and names.

## 6. Acceptance of v1

- Go through the spec point by point and fix every difference found.
- End-to-end tests of the main scenarios in the packaged application.
- Measure startup and work with a library of 1000 notes and a note of 1000 nodes.
- Application icon, version 1.0.0, installer. Bring the documentation up to date.

## 7. Tabs and moving text with the mouse (v2)

- Several notes in tabs, Ctrl+1…9, open tabs restored after a restart.
- Moving selected text from one node to another with the mouse.

## 8. Keyboard language marker (v2)

- Marker of the current keyboard language near the cursor after a pause in typing, with a setting.
- Windows does not report the layout to a web page. Start with a prototype, compare the options, and
  prefer the one with the fewest dependencies.

## 9. Background picture (v2)

- A picture for each appearance, repeated behind the text of the note, see
  [section 8.4 of the spec](spec.md#84-background-picture).
- Reliable copying into the user data folder. Failures never affect notes.
- Smooth typing and scrolling in a note of 1000 nodes, exact tiles at any scale of the screen.

## 10. Word completion

- The end of the word being typed is suggested from the words of the current book, see
  [section 5.8 of the spec](spec.md#58-word-completion). Tab accepts it.
- The choice of the suggestion is a part of the editor core, tested with Russian, Ukrainian and English.
- Counting the words of a large book never delays typing. Measure key press latency in a note of 1000
  nodes.

## 11. Bold text

- Ctrl+B and `<b>` in note files, see [section 5.9 of the spec](spec.md#59-bold-text). Other HTML tags
  are removed on reading.
- Text of notes never runs as code, see
  [section 9.2 of the spec](spec.md#92-protection-from-code-in-notes).
- Text that only looks like a tag is never lost after it was typed or pasted.

## 12. Links to notes

- Links between notes of one book and the context menu of the editor, see
  [section 5.10 of the spec](spec.md#510-links-to-notes).
- Earlier versions of the application cannot open a book with links, because they would lose them.
- A link can never lead to anything but a note of the book. Tested with hostile files.
