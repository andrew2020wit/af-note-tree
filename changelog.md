# Changelog

Changes that matter to users, the newest version first. The
[releases page](https://github.com/andrew2020wit/af-note-tree/releases) has earlier versions.

## Unreleased

### Changed

- Files and folders of the application now have names in lower case without spaces:
  - the program is `af-note-tree.exe` on Windows and `af-note-tree.app` on macOS;
  - it is installed into the folder `af-note-tree` on Windows, and `/opt/af-note-tree` from the `.deb`
    package;
  - the installers are named like `af-note-tree-setup-1.6.0.exe`.

  Windows, shortcuts and menus still show the name “AF Note Tree”.
- Settings are in the folder `af-note-tree`. The previous folder, `AF Note Tree`, is renamed at the first
  start, so the settings stay. Libraries with notes are not touched.

### When you update

- **Windows**: the installer moves the program to the new folder. A shortcut or a script that you made
  yourself for `AF Note Tree.exe` needs the new path.
- **macOS**: delete the previous “AF Note Tree” from the Applications folder. The new one does not replace
  it, because its name is different.
