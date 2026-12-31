# Changelog

Changes that matter to users, the newest version first. The
[releases page](https://github.com/andrew2020wit/af-note-tree/releases) has earlier versions.

## 1.9.0 (2026-12-31)

### Added

- Links to notes: select a text, press Ctrl+K and choose another note of the same book. A click with Ctrl
  opens the note in its own tab, and Ctrl+Enter opens the closest link of the node. Ctrl+Shift+K removes a
  link and leaves its text.
- The right mouse button opens a menu in the text of a note, with bold text and links.

### When you update

- A book with links cannot be opened in version 1.8.0 and earlier, because they would lose the links. Books
  without links open there as before.

## 1.8.0 (2026-12-31)

### Changed

- Enter in a node with children now adds its first child instead of the next node of the same level. In the
  middle of the text, the rest of the text goes to this child. Nodes without children, and Enter at the start
  of a node, work as before.
- Shift+Enter does what Enter did before: the new node is always of the same level.

## 1.7.0 (2026-12-31)

### Added

- Bold text: Ctrl+B switches the selected text, whole selected nodes, or the text that you type next.

### Changed

- Note files may have `<b>` for bold. All other HTML tags are removed when a note is opened, and their text
  stays. The file changes only when you edit the note. Tags that you type or paste in the application stay
  as text.
- Files and folders of the application now have names in lower case without spaces:
  - the program is `af-note-tree.exe` on Windows and `af-note-tree.app` on macOS;
  - it is installed into the folder `af-note-tree` on Windows, and `/opt/af-note-tree` from the `.deb`
    package;
  - the installers are named like `af-note-tree-setup-1.7.0.exe`.

  Windows, shortcuts and menus still show the name “AF Note Tree”.
- Settings are in the folder `af-note-tree`. The previous folder, `AF Note Tree`, is renamed at the first
  start, so the settings stay. Libraries with notes are not touched.

### When you update

- **Notes with HTML tags**: if you have written tags such as `<div>` in your notes, they are not shown any
  more, and are gone from the file after you edit the note. Do a full save in the previous version first:
  then the git history keeps them. Names in angle brackets that are not HTML, such as `Array<string>`,
  are not touched.
- **Windows**: the installer moves the program to the new folder. A shortcut or a script that you made
  yourself for `AF Note Tree.exe` needs the new path.
- **macOS**: delete the previous “AF Note Tree” from the Applications folder. The new one does not replace
  it, because its name is different.
