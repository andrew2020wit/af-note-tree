# AF Note Tree: user guide

> This guide is for version 1.9.0 for Windows, Linux and macOS.
> In other languages: [Українська](user-guide.uk.md), [Русский](user-guide.ru.md).
> There is also a short [video guide](video-guide.mp4).

AF Note Tree is an application for text notes. The notes are organized as a tree, and each note
is itself a tree too.

## Main terms

- **Library**: the folder where all your books are kept. The application works with one library at a
  time. Its folder is chosen in the settings.
- **Book**: a set of notes inside the library.
- **Note**: a tree of lines. Notes can be nested inside each other.
- **Node**: one line of a note. It can have child nodes.

There are no headings as a separate element: a parent node serves as a heading.

## Installation

Download the file for your system from the [releases page](https://github.com/andrew2020wit/af-note-tree/releases):

- **Windows**: “af-note-tree-setup-1.9.0.exe”. Run it and choose a folder for the program. The installer
  is not signed, so Windows may warn you about an unknown publisher.
- **Linux**: the file “.deb” for Debian, Ubuntu and similar systems, or the file
  “.AppImage” for the others. Allow the AppImage to run as a program, then start it: it needs no
  installation.
- **macOS**: the file with “arm64” for Apple silicon, or with “x64” for Intel. Open
  it and drag the application to the Applications folder. The application is not signed by a known
  developer, so macOS does not open it at first. Try to open it once, then press “Open Anyway” in System
  Settings, Privacy & Security. If you have version 1.6.0 or earlier, delete “AF Note Tree” from the
  Applications folder: the new one is called “af-note-tree” there.

The history of changes needs [git](https://git-scm.com). Your name and email must be set in it. If
they are not, the application will show you the commands when you do a full save.

## First start

At the first start the application asks you to choose a folder for the library. An empty folder is
the best choice. If the folder has no books but has other files, the application warns you and asks
for confirmation.

The next time the same library opens. If its folder is not found, for example because a drive is not
connected, the application offers to try again or to choose another folder.

## Application window

- **On the left** is the tree of books and notes. Above it are the buttons: save, undo, redo, search,
  focus mode, settings. Below them are the name of the library folder and the actions with books and
  notes: create, rename, delete.
  Books are sorted by name. You can change the width of the panel: drag its right edge.
- **On the right** is the current note, where you read and edit it. [Tabs](#tabs) appear above it if
  you have opened any.

The interface is in English. The title of the window shows the version of the application.
When the application starts, it opens the last note and restores the size of the window. You can type at
once.

## Books and notes

Start with a book: press the “New book” button. A new book or note is ready for you to type its name
at once. Enter or a click outside the field saves the name, Esc keeps the previous one. After the
name of a new note, Enter takes you straight to its text. Tab does the same after any note name.

| Key | Action in the tree |
|---|---|
| Up / Down, Home / End | select another book or note |
| Right | expand, or go to the first nested note if already expanded |
| Left | collapse, or go to the parent if already collapsed |
| Enter | go to the text of a note; expand or collapse a book |
| Tab | go to the text of a note, to the place where you stopped |
| Ctrl+Enter | open the note in its own tab and go to its text |
| Ctrl+N | new note after the selected one, or at the end of the book if a book is selected |
| Ctrl+Shift+N | new note inside the selected one |
| F2 | rename |
| Delete | delete (the application asks for confirmation) |
| Ctrl+Up / Ctrl+Down | move the note among its siblings |
| Ctrl+Right | nest into the note above |
| Ctrl+Left | move one level up, right after the parent |

Ctrl+S, Ctrl+F, Ctrl+N, Ctrl+Shift+N and Ctrl+, (settings) work in the whole window and with any
keyboard layout. The actions with books and notes are also in the right-click menu.

You can drag a note with the mouse: to a line between notes, into another note, or onto a book. If
you hold it over a collapsed note, that note expands. Esc cancels the move. A note cannot be moved to
another book.

When you delete a note, all the notes nested in it are deleted too.

The mark “missing” means that the file of the note has disappeared, and “unreadable” means that the
file of the note or book cannot be read. Select such a row, and an explanation appears on the right.
An unreadable book cannot be changed or deleted in the application, its files stay as they are.

## Tabs

You can keep the notes you often return to in tabs. To open a note in its own tab, click it in the
tree with Ctrl or with the middle mouse button. Ctrl+Enter and the menu item “Open in its own tab” do
the same.

A plain click does not add tabs. The notes you simply select in the tree replace each other in one
**temporary** tab, its name is in italics. To keep it for good, double-click it. Tabs of their own
stay until you close them yourself.

| Key | Action |
|---|---|
| Ctrl+1…9 | go to the tab with this number |
| Ctrl+Tab / Ctrl+Shift+Tab | go to the next or previous tab |
| Ctrl+W | close the current tab |

- You can also close a tab with its cross or with the middle mouse button. The text is not lost: it is
  saved as usual, and you can still undo your edits after opening the note again.
- A tab takes you back to where you were: to the same node, selection and place on the screen.
- Drag tabs with the mouse to change their order, Esc cancels the move. The right-click menu lets you
  close all the other tabs.
- A dot and a red triangle on a tab mean the same as [in the tree](#saving).
- If the tabs do not fit, scroll them with the mouse wheel.
- While there are no tabs of their own, the strip of tabs is not shown.

After a restart the tabs open again.

## Editing

| Key | Action |
|---|---|
| Enter at the end of a node | create the next node; if the node has children, create its first child |
| Enter in the middle of the text | split the node in two; if the node has children, the second part becomes its first child |
| Enter at the start of a node | add an empty node above |
| Shift+Enter | the same as Enter, but the new node is always of the same level |
| Backspace at the start of a node | merge with the previous node |
| Delete at the end of a node | join the next node |
| Tab at the start of a node | make the node a child of the previous node of the same level |
| Tab in the middle or at the end | accept a [suggested word](#word-completion) if there is one |
| Shift+Tab at the start of a node | move the node one level up, right after its parent |
| Shift+Tab in the middle or at the end | insert “ => ”, or another text from the [settings](#settings) |
| Up / Down | go to the adjacent visible line |
| Page Up / Page Down | go one screen up or down |
| Home / End | go to the start or end of the visible line |
| Ctrl+Home / Ctrl+End | go to the start or end of the note |
| Left at the start of a node / Right at the end | go to the previous or next node |
| Alt+Up / Alt+Down | go to the adjacent node of the same level |
| Alt+Left | go to the parent node |
| Alt+Right | go to the first child node |
| Ctrl+B | make text [bold](#bold-text), or back to normal |
| Ctrl+K | make the selected text a [link to a note](#links-to-notes) |
| Ctrl+Shift+K | remove a link and leave its text |
| Ctrl+Enter | open the closest link of the node in its own tab |
| Ctrl+Z | undo |
| Ctrl+Y or Ctrl+Shift+Z | redo |
| F8 | turn focus mode on or off |

The keyboard shortcuts cannot be changed yet.

For Tab and Shift+Tab the start of a node is the place before its first character. If long text takes
several lines, the starts of the other lines do not count. In an empty node both keys change the level.

If a node has children, Enter in the middle of its text leaves them with the first part, and Shift+Enter
gives them to the second part. When a node is merged, its children go to the previous node. The order of the
lines does not change.

An open note always has one active node. The application remembers the node where you stopped and
takes you back to it. A new note opens at its first node.

The application tidies up by itself when you leave a node:

- it removes spaces at the start and end of the text;
- it deletes an empty node if it has no children.

### Selection and clipboard

Inside a node you select text. If you go beyond its border, whole nodes are selected, together with
everything nested in them. You can select with the mouse or with the movement keys and Shift.
You can cut, copy and delete the selection, or replace it by pasting.

- A double click selects a word, a triple click selects the whole text of the node.
- Ctrl+A selects the text of the node, and pressed again, all nodes.
- Tab and Shift+Tab change the nesting of all selected nodes at once.
- While whole nodes are selected, typing does nothing, so that an accidental key does not replace
  them. Esc removes such a selection.

A single line is pasted into the text at the cursor. If there are several lines, each becomes a
separate node after the current one.
Tabs at the start of a line set the nesting, and a tab inside the text is replaced with a space.

### Bold text

Select text and press Ctrl+B to make it bold. Press again to make it normal. If whole nodes are selected,
all their text changes. If nothing is selected, Ctrl+B chooses how the text that you type next will look.

- Text copied inside the application stays bold. Other programs get it without formatting, and text from
  them is pasted without formatting too.
- In the note file bold text is between the tags `<b>` and `</b>`. When a note is opened, all HTML tags
  in its file that the application does not use are removed, and the text between them stays. The file
  itself changes only after you edit the note.
- You can write about HTML in your notes: tags that you type or paste stay as text. In the file `<div>`
  then looks like `&lt;div>`.

### Links to notes

A text in a note can lead to another note of the same book.

1. Select the text and press Ctrl+K, or choose “Link to a note…” in the menu of the right mouse button.
2. The list shows notes with the selected text in their names. To find another one, type a part of its
   name, or clear the field with the button × and choose with Up and Down.
3. Press Enter or click the note.

Links are underlined. Point at a link to see the name of its note.

- **Open**: hold Ctrl and click the link (Cmd on macOS). Ctrl+Enter opens the link at the cursor, or the
  closest one in the same node. The note opens in its own tab.
- **Change**: put the cursor on the link and press Ctrl+K.
- **Remove**: put the cursor on the link and press Ctrl+Shift+K. The text stays.

A link leads to the whole note, not to a place in it. You can rename and move notes, their links still
work. If a note is deleted, links to it stay in the text, and the application tells you about it when you
open them. If you paste a link into another book, only its text is pasted.

A book with links cannot be opened in version 1.8.0 and earlier.

### Menu of the right mouse button

The right mouse button in the text of a note opens a menu: make text bold, and make, open or remove a link.
On Windows and Linux the same menu opens with the menu key.

### Moving with the mouse

You can drag the selection to another place in the same note: press on the selection and move the
mouse. A mark shows where it will go. If there is no mark, nothing will change. Esc cancels the move,
and Ctrl+Z takes everything back in one step.

- **Text** moves to any visible node or to another place in its own node. The application does not add
  or remove spaces.
- **Whole nodes** move between other nodes together with everything nested in them. The start of the
  line shows the level: move the mouse to the right to nest the nodes deeper, and to the left to move
  them up.

To select one whole node, press Shift+Down, then Shift+Up.

Near the top and bottom edges the note scrolls by itself. To put the cursor inside the selection, just
click there.

### Input language

When you stop typing, a small mark with the keyboard language appears near the cursor: EN, UK, RU and
so on. It shows which language you will continue in, before the first letter.

- The mark is to the right of the cursor, or below it, between the lines, if there is text there.
- The mark appears 3 seconds after you last typed. You can change the time in the
  [settings](#settings): Show language after.
- It stays on the screen until you start typing. If you move the cursor, the mark moves with it.
- After you switch to another language, the mark appears at once, without waiting.
- The mark has the same color as the cursor.
- There is no mark while text is selected, while a [word is suggested](#word-completion), and while
  you are working outside the text of the note.
- If Windows has only one input language, the mark does not appear.

You can turn the mark off in the [settings](#settings): Keyboard language. It shows the language, not
the layout, so two English layouts look the same.

### Word completion

While you type a word, its continuation may appear in a pale color after the cursor. Press Tab to accept
it, or just go on typing.

- The words come from all notes of the current book and from their names. Words of other books are not
  suggested.
- If the book has several forms of a word, only their common part is suggested, and you type the ending
  yourself. For example, after “lib” you get “librar” if the book has “library” and “libraries”.
- A suggestion appears after the third letter, at the end of the text of a node. There is none if the book
  has too many different words with this beginning.
- Esc hides the suggestion until the end of the word. Ctrl+Z takes back an accepted one.
- Without a suggestion Tab does nothing here. To nest the node, go to its start first.
- Words with digits are never suggested, so parts of most passwords and keys do not appear.

You can turn the suggestions off in the [settings](#settings): Word completion.

### Focus mode

In a large note you can hide what you do not need. In focus mode you see only:

- the active node, its siblings and its direct children;
- all its parents and their siblings.

Turn it on and off with F8 or with the button above the tree. The application remembers your choice.
When the mode is off, all nodes are visible.

Every node has a small circle next to it. It is empty if the node has no children. If there are children,
it is filled, and a thin line goes along them. A ring around a filled circle means that the children are
hidden now: go to this node, and they appear.

When you go to another node, it stays in the same place on the screen, and the nodes around it expand
and collapse. This is why an empty space may appear above a short note. It disappears if you scroll
the note.

Hidden nodes are selected, copied, moved and deleted together with their visible parent.

## Saving

**Autosave** writes changes to disk 1–2 seconds after the last edit, and also when you switch to
another window or close the application. If you type without pauses, the text is written about every
5 seconds.
Such notes are still marked as unsaved.

**A full save** is started by you: Ctrl+S or the first button above the tree. It covers the whole
library and creates an entry in the git history with the date and time.

**Dots in the tree** show what is not in the history yet:

- a filled dot: on a note, it is not saved; on a book, its name has changed, or the names, order or
  nesting of its notes;
- an empty circle: there are unsaved notes inside a collapsed row;
- a red triangle: the text could not be written to disk;
- a dot on the save button: there is something to save in the library, for example a deleted note.

**If writing fails**, for example because the file is used by another program or a drive is
disconnected, the application tells you and tries again every 5 seconds. The text stays in the window.
Do not close the application while you see a red triangle.

**When you close the window**, it first writes everything to disk. If this fails, the application shows
what will be lost and offers to try again (Try again), to keep the window open (Keep open) or to close
it without saving (Close without saving).

**Undo** (Ctrl+Z or the button above the tree) works for the changes made since the application was
started, even after a full save. Each note has its own undo history.

Before deleting a note or a book, the application asks for confirmation.

## History of changes

The history is kept by git, so it must be installed on the computer. Without git, notes are saved, but
there is no history. The application tells you about this when you do a full save.

The application cannot show the history or go back to old versions. Any program for working with git
can do this. Notes are stored as plain text files. They are in the `data` folder inside the folder of
the book. The names of the folders and files are internal, and the names of the book and notes are in
the file `book.json` next to `data`.

A full save writes the changes to the current git branch. The application never switches branches. If
you have opened an old version in git or have not finished a merge, the notes are saved to disk, but
there is no entry in the history, and the application explains why.

Do not choose a folder with unrelated files for the library: a full save will add them to the history
too. The application warns you about this.

If files were changed outside the application, it reads them again when you return to its window. If
the same note has edits that are not written yet, the application shows both versions and asks which
one to keep: yours (Keep my version) or the one on disk (Keep the version on disk). The other version
is lost. If the file or the note was deleted, you can write your version again. If the file can no
longer be read, you can save your version as a new note.

If the application finds a note file that is not in `book.json`, it adds this note to the end of the
tree. If the file of a note has disappeared, the note is marked as missing.

The application does not send your notes anywhere.

## Search

Press Ctrl+F or the button with a magnifying glass above the tree. The search covers the whole library
at once: the names of notes and their text, including text that is not saved yet. The case of letters
does not matter. The phrase is searched for as a whole, just as you typed it.

Notes found by name are shown first, then the nodes with matches. The parents of a node are shown above
its text, and the book is shown next to the name of the note.

| Key | Action in the search |
|---|---|
| Up / Down | select another result |
| Page Up / Page Down | move several results at once |
| Enter | open the note at the found node, with the found text selected |
| Ctrl+Enter | the same, but in its own tab |
| Esc | close the search and return to where you were |

You can also open a result with a click. If there are many results, more appear when you reach the end
of the list.

The search remembers the last query. To go to the next result, press Ctrl+F, Down and Enter. To search
for something else, just start typing.

## Settings

Press Ctrl+, (Ctrl and comma) or the last button in the top row above the tree. The settings open in
place of the tree, and the note stays next to them: you see every change on your text at once.
There is nothing to save. Close the settings with the same keys, the cross or Esc, and you return to
where you were.

| Setting | What it changes |
|---|---|
| Appearance | as in the system (System), light (Light) or dark (Dark) |
| Font, Size | the font of the note, from those installed on the computer, and its size |
| Indent of children | the indent of child nodes in pixels |
| Cursor thickness | the thickness of the cursor (the cursor does not blink) |
| Text, Background, Cursor | the colors of the text, background and cursor in the note |
| Picture, Picture strength | the [picture](#background-picture) under the text of the note and its strength in percent |
| Focus mode | focus mode |
| Keyboard language | the mark of the [input language](#input-language) near the cursor |
| Show language after | how many seconds after you last typed the language mark appears: from 1 to 60, 3 by default |
| Word completion | [suggestions](#word-completion) of words while you type |
| Shift+Tab inserts | the text that Shift+Tab puts at the cursor, together with its spaces; if the field is empty, nothing is inserted |
| Autosave after | how many seconds of pause before the text is written to disk |
| Library | the library folder |

- If a value differs from the default, a round arrow appears next to the name. It restores the default
  value.
- The light and dark appearances have their own colors and their own picture. You change them for the
  appearance that is on now.
- If you choose only the background, the application picks a readable text color for it. If the colors
  you have chosen are hard to read, the settings warn you.
- In the high contrast mode of Windows all colors come from the system, not from the settings.
  The picture is not shown then.

### Background picture

You can put a picture under the text of the note, for example a paper texture. Press the button in the
Picture row and choose a PNG, JPEG or WebP file: up to 20 MB and up to 4096 pixels on each side.
Animated pictures are not supported.

- The picture is repeated as tiles at its natural size: one pixel of the picture is one pixel of the
  screen. It scrolls together with the text.
- The background color (Background) is visible through transparent places.
- If the picture is too bright, reduce Picture strength: the lower the percentage, the more it fades
  into the background color.
- On a dark picture the application picks light text by itself, on a light one it picks dark text. If
  the text is hard to read on a part of the picture, the settings tell you roughly how large that part
  is.
- The application keeps its own copy, so you can move or delete the original file.
- To remove the picture, press the round arrow next to the word Picture.
- If the copy is lost or damaged, the note opens with the plain background, and the settings offer to
  choose a picture again.

### Another library and the settings file

**Another library** is opened with the “Open another library…” button. First the application writes
everything from the current one to disk. If this fails or the new folder cannot be opened, the previous
library stays open. After the switch you can no longer undo the changes made in the previous library.

The settings are stored separately from the library. If the settings file is damaged, the application
starts with the default settings, tells you about it and keeps a copy of the damaged file.

## Limitations

- Notes contain only text: no pictures or tables, and no formatting except bold.
- Links lead only to notes of the same book, not to web pages, files or notes of other books.
- The application is designed for small notes. The guideline is up to 1000 notes in a library and up to
  1000 nodes in a note. This is not a hard limit.
- The mark with the keyboard language works only on Windows.
- On macOS the shortcuts use Ctrl as well, not Cmd. Only the usual actions of the menu, such as copying
  and pasting, use Cmd, and so does a click that opens a note in its own tab. macOS may take some keys
  for itself, for example Ctrl+Up.
