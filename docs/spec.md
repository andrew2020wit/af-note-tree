# AF Note Tree: specification

Source of truth for product behavior and data formats. Everything outside
[Open questions](#open-questions) is decided. Do not implement an open question
without a decision from the project owner.

Release labels: **v1** is the first version, **v2** is the second stage,
**later** is postponed without a date. Unlabeled requirements belong to v1.

## 1. Product

A desktop application for text notes organized as a tree. Each note is itself a
tree of short text lines.

The goal is pleasant work with text notes. An excellent UI is a requirement, not
a nice-to-have.

### Priorities

Mandatory:

1. Reliability, above all for saving notes.
2. Fast and smooth operation after startup.
3. Excellent UI.

Desirable, never at the expense of the mandatory items:

- fast startup;
- few dependencies (git may be an external one);
- cross-platform support. Windows comes first.

### Non-goals

- Anything but text: no images or imitation of tables. The only formatting is
  [bold text](#59-bold-text), and the only links are [links to notes](#510-links-to-notes). A [background picture](#84-background-picture) is a part of the
  appearance, not of a note.
- Headings as a separate concept. A parent node can be read as a heading.
- Node attributes (checkboxes, colors). None are planned.
- Built-in commit history or rollback. External git tools cover this.
- Very large notes. There is no hard limit, but notes are expected to be small.

### Expected scale

Up to 1000 notes in a library and up to 1000 nodes in a note. These are estimates
of a typical library, not limits. The application must stay fast at this scale.

## 2. Terms

| Term | Meaning |
|---|---|
| Library | A folder with books and a git repository. |
| Book | A folder inside the library that contains notes. |
| Note | A named tree of nodes, stored in its own file. Notes form a tree within a book. |
| Node | One line of text with an optional parent and children. |
| Active node | The node being edited. An open note always has exactly one. |
| Autosave | Writing changes to disk without a commit. |
| Full save | Writing all changes to disk and committing them. |
| Unsaved note | A note that differs from the last commit, even if it was autosaved. |
| Tab | A note in the strip above the main area. See [Tabs](#62-tabs). |

The application works with exactly one library at a time. Its path is a setting.

## 3. Storage

```text
library/
  .git/
  h4w8c2nt/            book folder, named with the book id
    book.json
    data/
      k3f9x2ab.txt     note file, named with the note id
      p7m1q8zd.txt
```

An id is 8 random lowercase letters and digits. It never changes, so renaming a note
changes only `book.json`. The accepted cost is that names are not readable in a file
manager.

### 3.1 book.json

The table of contents of a book: the names, order and nesting of its notes.

```json
{
  "formatVersion": 1,
  "name": "Work",
  "notes": [
    {
      "id": "k3f9x2ab",
      "name": "Project",
      "children": [
        { "id": "p7m1q8zd", "name": "Ideas" }
      ]
    }
  ]
}
```

- `formatVersion`: version of the book format, including its note files. If it is newer
  than the application supports, report it and do not write to the book. It is 1, or 2 when the book has
  or had [links to notes](#tags).
- `name`: one non-empty line. Names do not have to be unique.
- `notes`: top-level notes. Array order is the display order at every level.
- `children`: nested notes. Omitted when there are none.

The file is written with indentation to keep git diffs readable. Creation dates, the
last active node and expanded branches of the left panel are not stored in it.

Books have no stored order. They are sorted by name.

Failures and external edits:

- When creating a note, write the note file first, then `book.json`. When deleting,
  update `book.json` first, then remove the note file. An interrupted operation can
  leave an extra file, but never a reference to a missing one.
- Deleting a book first leaves it without notes in `book.json`, then removes the note files,
  and `book.json` at the end. If a file cannot be removed, the book stays usable and can be
  deleted again.
- A note file that is missing from `book.json` is added to the end of the top level and
  named after its first line. A deleted note may therefore return after a crash, which
  is better than losing text. Files without text are ignored. The note is written to
  `book.json` with the next change of the book, not on reading.
- A note in `book.json` without a file is shown as missing. Do not silently create an
  empty file.
- If `book.json` is missing or cannot be read, report the error and never overwrite the
  file. Its existing notes can still be saved.
- A note file that is not valid UTF-8 is shown as unreadable and never overwritten.
- Deleting a book removes only its own files. Unknown files in the folder are kept.

### 3.2 Note file

Text that contains only the node tree. The note name is in `book.json`.

- One line is one node.
- The number of leading tabs is the depth of the node. Top-level nodes have none.
- The rest of the line is the node text, with [tags for bold text and links](#tags).
- Line order is the display order.

`→` marks a tab in this example:

```text
Groceries
→Vegetables
→→Carrots
→Bread
Call the bank
```

The format is lossless because node text cannot contain tabs or line breaks.
There are no node ids, so orphans and cycles are impossible.

Writing:

- UTF-8 without BOM, LF line endings.
- Empty nodes without children are not written.
- An empty node with children is written as its leading tabs only.

Reading must tolerate external edits:

- Accept LF and CRLF, with or without BOM.
- If a line is more than one level deeper than the previous line, treat it as a
  direct child of the previous node. Lines with equal indentation stay siblings.
- Drop empty nodes without children.

#### Tags

`<b>` and `</b>` mark bold text, and have no attributes. `<a href="k3f9x2ab">` and `</a>` mark a link to
the note with this id in the same book. There are no other allowed HTML tags.

Reading a note:

- Every other HTML tag is removed, and the text between tags stays. So `<script>run()</script>` becomes
  the text `run()`. Attributes of `<b>` are removed too.
- A link must have exactly an id in `href`: 8 lowercase letters and digits in double quotes, as the last
  attribute. Its other attributes are removed. An `<a>` with anything else, for example a web address, is
  removed like any other tag.
- A link ends with its line, or where another `<a>` begins. A link to a note that does not exist stays:
  the note may come back, for example with a git checkout.
- Only names that HTML has or had count as tags. `Array<string>`, `<user@example.com>` and comments are
  text, and so is `a<b and c>d`: after a name of one letter every attribute needs a value.
- Bold text ends with its line. A `</b>` without its beginning is ignored, tags inside each other count
  as one.
- The file itself does not change until the user edits the note, like with other differences that do not
  matter. After that the removed tags are only in the git history.

Writing a note:

- Text that the user has typed or pasted is never lost, also when it looks like a tag. It is escaped:
  `<div>` is written as `&lt;div>`, and `&lt;div>` as `&amp;lt;div>`. Reading takes the escape away.
- Nothing else is escaped. Other `<`, `>` and `&` are written as they are, so files stay readable.

Bold text did not change `formatVersion`. Notes of versions up to 1.6.0 are read by the same rules without
a migration, so unescaped tags in them are removed too. This is a decision of the project owner. Those
versions can still open and write files without links, and show the tags in them as text.

Links need `formatVersion` 2, because versions up to 1.8.0 would remove them while writing a note. Those
versions do not open such a book and say that it was made by a newer version.

- Books of the format 1 are read as they are. Nothing in their notes has to change.
- The version of a book is raised right before its first note with a link is written. If this is
  interrupted, the book has a newer version than it needs, and nothing is lost. If `book.json` cannot be
  written, the note is not written either, and is [tried again](#41-reliable-writes).
- A book without links keeps the format 1, so earlier versions can still open it. The version never goes
  down.

### 3.3 Forbidden characters

Node text never contains tabs or line breaks. In imported or pasted text:

- each line becomes a separate node;
- leading tabs define depth;
- a tab inside the text becomes one space.

### 3.4 Opening a folder

If the folder has no books but has other files, ask the user before opening it as a
library, because a full save would commit all those files. Hidden files do not count.
The question is asked again on the next start if there are still no books.

On the first start the user chooses the library folder. Later starts open the same
folder. If it does not exist, say so and offer to try again or to choose another folder.
Never create the missing folder. A folder becomes the library in the settings only after
it has been opened.

## 4. Saving

### 4.1 Reliable writes

Write every file to a temporary file in the same folder, flush it to disk, then
rename it over the target. A crash at any moment must leave either the old or the
new version, never a partial file.

A failed write must be shown to the user, and the changes must stay in memory. Writing is
tried again every 5 seconds until it succeeds, and also with every autosave. The note has a
special mark in the tree meanwhile. Other notes are written as usual.

If the library folder disappears, for example with its drive, nothing is written and the folder
is not created. The window goes on showing the notes, and writes them when the folder is back.

Temporary files left by a crash are removed when the library is opened. They are never
committed.

### 4.2 Autosave

Autosave writes changed files without a commit:

- 1 to 2 seconds after the last edit (the delay is a setting);
- when the window loses focus;
- when the application closes.

Continuous typing must not postpone autosave indefinitely: the text is written at latest
5 seconds after the first change, or after the delay from the settings if it is longer.

Autosaved notes are still shown as unsaved, including after a restart. A note is unsaved when
its text in memory differs from the file, or the file differs from the last commit. Undoing back
to the committed text removes the mark after the next autosave. Without git the marks of the
previous session are not known.

### 4.3 Closing

The window closes only after everything is on disk, including unfinished text of an input method
and a name that is still being typed. This applies to every way of closing, also to quitting the
application.

- If something cannot be written, the window stays and tells what would be lost. The user can try
  again, keep the window open, or close without saving.
- If writing takes longer than a second, the user is told and can keep the window open or close
  without saving.
- If a note has a conflict, the user chooses the version first, then the window closes.
- If the page of the window does not respond for 5 seconds, the main process offers to wait or to
  close without saving. After a crash of the page the window closes at once.
- After the window is closed, the process waits for the last writes for 10 seconds at most.
- Shutting down Windows is delayed only while there is text that is not on disk. The window then
  closes by itself.

### 4.4 Full save

Triggered by the user with Ctrl+S or the button in the toolbar. It always covers the whole
library: write all changed files, then commit everything to the current branch. The commit
message is the date and time.

- Do not create empty commits.
- A failed commit must not affect files already written. Report the error and
  keep the notes marked as unsaved.
- If a note cannot be written, there is no commit, and the user is told about it.
- Conflicts are decided before the commit.

### 4.5 Git

- Use the git installed on the system.
- Initialize a repository in the library when there is none, with the `main` branch.
- The repository must be in the library folder itself. If the library is inside another
  repository, it still gets its own. The outer one is never used, not even when the repository
  of the library is damaged. This is reported as an error of git.
- Never switch branches.
- Do not commit when the library is not on a branch (detached HEAD) or has unresolved
  merge conflicts. Files are still saved, and the user is told the reason.
- If git is missing, or `user.name` / `user.email` is not configured, saving files
  must still work, and the user must be told why there is no commit.
- Never push, and never rewrite history.

### 4.6 External changes

Files may change outside the application, for example after `git checkout`. The application
reads all files again when the window gets the focus. A note without changes in memory takes the
new text and loses its undo history. If the note has changes in memory that are not on disk, ask
the user which version to keep.

Before writing a note, compare its file with the text that was last read or written. If
they differ, do not write and ask the user.

The question shows both versions with their differences and cannot be closed without a choice:

| What happened to the file | Choices |
|---|---|
| It has another text. | Keep the version in memory, or the one on disk. |
| It does not exist, but the note is in its book. | Write the version in memory, or discard it. |
| The note is not in its book any more. | Restore the note, or discard the version in memory. |
| It is not valid UTF-8. | Save the version in memory as a new note, or discard it. |

- There is no question when both versions are the same or when the file gets its old text back.
- If the file changes once more after the choice, the user is asked again.
- A restored note is placed at the end of its book with its old name. A deleted book is created
  again with this note.
- The question may appear while the user is typing. No button has the focus at first, and the
  buttons do not work for half a second, so that nothing is chosen by accident.
- Changes in memory stay on the screen even if the file of the note cannot be read.
- If the library cannot be read, the window stays as it was, and the user is told.

### 4.7 Undo

Undo covers changes made in the current session. A full save does not clear it.
Undoing past a save makes the note unsaved again.

Edited text and undo history stay in memory while other notes are open, also after the tab of the
note was closed.

Undone changes can be redone until a new change is made. Consecutive typing within one
word is one undo step. Moving the cursor or changing the active node is not a step.

Each note has its own undo history. Deleting a note or a book requires confirmation.

## 5. Editor

Only the active node is editable. All other nodes are only shown.
Long text wraps visually within its node.

An open note always has exactly one active node:

- When a note is opened, its last active node becomes active again. If there is none,
  the first node becomes active.
- The last active node is remembered between restarts. It is stored outside the
  library, so moving between nodes never makes a note unsaved. Nodes have no ids, so a
  remembered position may be outdated after an external change. Then use the first node. An
  empty active node is not saved, so the node above it is remembered instead.
- A note without nodes opens with one empty active node.

### 5.1 Keys

Key bindings are fixed in v1.

| Key | Action |
|---|---|
| Enter at the end | Create an empty node and make it active: the first child if the node has children, otherwise the next sibling. |
| Enter in the middle | Split the node at the cursor. The second part becomes the first child if the node has children, otherwise the next sibling. |
| Enter at the start | Create an empty node above and make it active. |
| Enter in an empty node | Nothing, unless the node has children: then as at the end. |
| Shift+Enter | The same as Enter, but the new node is always a sibling, also when the node has children. |
| Backspace at the start | Merge the node with the previous one. |
| Delete at the end | Merge the next node into this one, with its children. |
| Tab at the start | Make the node a child of its previous sibling. Does nothing without one. |
| Tab in the middle or at the end | Accept the [suggested end of the word](#58-word-completion). Does nothing without one. |
| Shift+Tab at the start | Reverse of Tab: move the node one level up, right after its parent. |
| Shift+Tab in the middle or at the end | Insert the text from the [settings](#8-settings), ` => ` by default. |
| Up / Down | Move by visible lines, within a node and between nodes. |
| Page Up / Page Down | Move by the height of the window. |
| Home / End | Move to the start / end of the visible line. |
| Ctrl+Home / Ctrl+End | Move to the start / end of the note. |
| Left at the start / Right at the end | Move to the previous / next visible node. |
| Alt+Up / Alt+Down | Move to the previous / next sibling. |
| Alt+Left / Alt+Right | Move to the parent / first child. |
| Shift with any key that moves the cursor | Extend the selection. |
| Ctrl+A | Select the text of the node. When it is selected already, select all nodes. |
| Escape | Hide the suggested end of the word. Leave the selection of nodes and return to the active node. |
| Ctrl+B | Switch [bold text](#59-bold-text) on or off. |
| Ctrl+K | Make the selected text a [link to a note](#510-links-to-notes), or change the link at the cursor. |
| Ctrl+Shift+K | Remove the links in the selection or at the cursor. Their text stays. |
| Ctrl+Enter | Open the closest link of the active node in [its own tab](#62-tabs). |
| Ctrl+Z | Undo. |
| Ctrl+Y, Ctrl+Shift+Z | Redo. |
| F8 | Switch focus mode on or off. Works everywhere in the window. |
| Ctrl+, | Open or close the settings. Works everywhere in the window. |
| Ctrl+1…9 | Switch to the tab with that number. Works everywhere in the window. |
| Ctrl+Tab / Ctrl+Shift+Tab | Switch to the next / previous tab. Works everywhere in the window. |
| Ctrl+W | Close the current tab. Works everywhere in the window. |

When a node with children is split with Enter, the children stay with the first part, after the
second one. With Shift+Enter they go to the second part. At the end of the node, Shift+Enter puts the new
sibling after all its children. When a node is merged on Backspace, it joins the previous visible node,
which also receives its children. None of these operations, including Delete, changes the order of lines.

The start for Tab and Shift+Tab is the place before the first character of the node, not the start of
every visible line. An empty node has only this place, so there both keys change the depth.

When Shift+Tab changes the depth, it does not change other nodes: the siblings below the moved node stay
with their parent, so the node moves below them. While whole nodes are selected, Tab and Shift+Tab change
the depth of all of them. Shift+Tab does nothing when they belong to different parents.

The inserted text is one undo step. It replaces selected text, like a paste, wherever the selection
begins. Tab does nothing with selected text. The keys never move the focus out of the note.

Keys that move the cursor inside the text and are not in the table, such as Ctrl+Left, work as
in any text field. Keys that move up and down keep the horizontal position of the cursor, also
across shorter lines. Letter keys are found on any
keyboard layout.

Cut, copy, paste and delete work on text within a node and on whole selected
nodes. The clipboard has text without tags: one line per node, tabs for depth. On Windows
its line breaks are CRLF, because some programs do not understand others. When something in it is
bold, the clipboard also has the note file format, under a type that only this application reads.

- Text of other programs is pasted as it is: tags in it are a usual text, and its own formatting is
  ignored.

- A single pasted line is inserted into the text at the cursor.
- Several lines become nodes after the active node and its subtree, or replace the
  active node when it is empty and has no children.
- If whole nodes are selected, pasted nodes replace them.
- After deleting nodes, the next sibling becomes active, otherwise the previous
  sibling, otherwise the parent.

### 5.2 Automatic cleanup

When a node stops being active:

- trim spaces at both ends of its text;
- remove it if it is empty and has no children.

An empty node that has children is never removed automatically.

### 5.3 Selection

A selection inside one node selects text. When it crosses the node boundary, it
selects whole nodes. Selecting a node also selects its whole subtree. The active node stays
the same while the selection is extended.

- With the keyboard, every press adds or removes something visible: nodes that are selected
  already as a part of a subtree are passed at once.
- Selecting all nodes makes the first node active.
- While whole nodes are selected, typing and Enter do nothing, so that an accidental key press
  does not replace them or scroll the note. Delete, Backspace, Tab, cut and paste work on them.
- Up, Left and Home put the cursor before the selected nodes. Down, Right and End put it after
  them.

With the mouse:

- A click puts the cursor at the closest place, also outside the text and on the selection.
- A double click selects a word, a triple click selects the text of the node.
- Shift with a click extends the selection.
- The note scrolls while the pointer is held at the top or bottom edge.

### 5.4 Focus mode

An optional mode that hides distant nodes. When it is off, all nodes are visible.
There is no manual collapsing in v1. When focus mode is on, only these nodes are
visible:

- the active node;
- its direct children;
- its siblings;
- all its ancestors;
- all siblings of its ancestors.

When visibility changes, the active node must keep its position on the screen.
Other visibility rules may be added later.

- The mode is switched with F8 or the button in the toolbar, and is stored in the settings.
- If the note is too short to keep the position, empty space appears above or below it. The
  space goes away when it is scrolled out of the window.
- A node that was hidden before it became active has no position to keep. It is scrolled into
  view, for example after a search or undo.
- The window still scrolls when a key moves the cursor close to its edge.
- Keys go by visible nodes. Only Ctrl+Home and Ctrl+End go to the first and the last node of
  the whole note.
- Hidden nodes belong to the subtree of a visible one, so they are selected, copied, moved and
  deleted together with it.
- Backspace at the start joins the text to the previous visible node, above the hidden
  children of that node.

### 5.5 Display

- Each child is indented relative to its parent. The indent is a setting in pixels. A thin line
  goes down from every parent along its descendants.
- Lines are not longer than about 90 characters. In a wide window the note is in the middle of the
  main area. The space between nodes is larger than between the lines of one node.
- When the text wraps in another way, for example after a change of the font or of the window
  width, the active node keeps its position on the screen. If it is out of view, the first visible
  node does.
- Every visible node shows a marker of the same size: a filled circle when the node has children, and an
  empty one when it has none. A ring around a filled circle means that focus mode hides the children.
- The cursor does not blink. Its color and thickness are settings. It is hidden while text is
  selected, and pale while the editor does not have the focus.
- The cursor stays in view with some text around it. A note opens with its active node in view.
- A [picture](#84-background-picture) can lie behind the text. It begins at the top of the note and is
  scrolled together with the text.
- After a pause in typing, the [language of the keyboard](#57-keyboard-language-marker) is shown next
  to the cursor.

### 5.6 Moving with the mouse

The selection can be dragged to another place of the same note. This is always a move, never a
copy, and one undo step. The moved text or nodes stay selected.

- A drag starts when the button is pressed on the selection and the pointer moves by 5 pixels.
  Without moving it is a click. A double or triple click, a press with Shift and a press outside
  the selection select as usual. Over the selection the pointer is an arrow.
- A mark shows where the selection would land. When there is no mark, releasing the button changes
  nothing: outside the note, in the selection itself, and where nothing would change.
- The note scrolls while the pointer is held at the top or bottom edge.
- Escape cancels the move, and so do switching to another window and a change of the note from
  outside. Other keys do nothing meanwhile.

**Text** goes to the closest place in the text of any visible node, and its node becomes active. It is
moved exactly as it is, no spaces are added or removed. A node that has given all its text and has
no children disappears by the rules of [cleanup](#52-automatic-cleanup).

**Whole nodes** go between other nodes together with their subtrees.

- The mark is a line that starts at the level of the moved nodes. The level follows the hand:
  straight up or down keeps it, one indent to the side changes it by one. It is limited by the
  nodes around, so that no other node gets another parent.
- Nodes cannot be moved into themselves. At their own place only the level can change.
- Selected nodes from different levels become siblings.
- In focus mode the place after a node with hidden children is after all of them. One level deeper
  means the last child of that node.

### 5.7 Keyboard language marker

A small code of the language, such as EN, UK or RU, near the cursor. The user sees what is going to be
typed before the first letter.

- It appears when some time has passed after the last change of the text. The time is chosen in the
  settings: from 1 to 60 seconds, 3 by default.
- Then it stays until the next change of the text. Moving the cursor and opening another note neither
  hide it nor start the time again: the marker goes together with the cursor.
- A switch to another language shows it at once, also right after typing. A switch between two layouts
  of the same language does not count.
- It is to the right of the cursor when there is no text and enough space for it. Otherwise it is below
  the cursor, between the lines, where its small capital letters have enough height. With the smallest
  fonts it can reach the next line. It is drawn under the text, takes no mouse events and never moves
  the text.
- It has the color of the cursor, also when the user has chosen that color.
- It is hidden with a selection, during a drag, and while the text of the note does not have the focus:
  in another window, in a dialog, in the tree.
- It shows the language, not the layout: two English layouts look the same. With only one language in
  the system there is nothing to tell, so there is no marker until the user switches to another one.
- When the language cannot be found out, there is no marker, and everything else works as usual.
- The marker is on by default, because it helps those who have several languages, and the others
  do not see it. It is switched off in the settings.

How the language is found is described in [Technology](#91-language-of-the-keyboard).

### 5.8 Word completion

While the user types a word, the rest of it is suggested in a pale color to the right of the cursor. Tab
accepts the suggestion.

**Words** come from the current book only: from the texts of all its notes, including text that is not on
disk yet, and from their names. Words of different books are never mixed. Nothing is stored: the words
are counted again after a start. A word consists of letters, and may have apostrophes inside. Words with
digits are left out, because they are often parts of passwords and keys. The word being typed does not
count.

**What is suggested.** Many languages change the ends of words, and the right ending is hard to guess.
So the common part of the forms comes first, and the user types the ending:

1. Take the words of the book that begin with the typed letters, regardless of the case.
2. Put together the words that have the same beginning of 4 letters or more and differ only in the
   last 3 letters or less.
3. Take the group that occurs most often in the book, and suggest its common beginning. If there is only
   one form, this is the whole word.

- At least 3 letters must be typed, and the suggestion must add at least 2.
- There is no suggestion when the typed letters are already a word of the book, or when the group has less
  than 30 % of all occurrences of the words from step 1.
- The typed letters are never changed. The added ones are written as they are in the book most often,
  or in capitals when all typed letters are capitals.

This is not a real analysis of words, so the suggested part is sometimes longer or shorter than the
root. Simulated on the Russian user guide, 47 % of the suggestions are right, compared with 24 % when the
most frequent whole word is suggested, and Tab saves 16 % of key presses. A suggestion remains after
0.5 % of finished words. It never takes Tab away from changing the depth, which works only at the start of
a node.

**When it is shown.**

- It appears only after a letter is typed at the end of the text of a node. It disappears when the
  cursor moves, and after any other change, for example Backspace or undo.
- Escape hides it until the end of the word. Shift+Tab does not accept it, and inserts its own text after
  the typed letters.
- An accepted suggestion is one undo step: Ctrl+Z returns the letters that were typed.
- It never moves the text and takes no mouse events. If it does not fit into the window, it is not shown,
  and Tab does nothing.
- It is hidden while the text of the note does not have the focus, and during unfinished text of an input
  method. The language marker is hidden while there is a suggestion.
- It is on by default and is switched off in the settings.

The words are counted in the background in small portions after a note of another book is opened. Until
this is finished, only the words counted so far are suggested. Then only the changed nodes are counted
again. Measured on a book of 1000 notes with a note of 1000 nodes open: a letter takes 3 to 4 ms, the same as
without suggestions, also while the words are being counted.

### 5.9 Bold text

Ctrl+B switches the selected text between bold and not bold.

- If only a part of the selection is bold, all of it becomes bold.
- With whole nodes selected, it works on all their text, also in nodes hidden by focus mode.
- Without a selection it chooses the format of the text typed next. This is not an undo step, and is
  forgotten when the cursor moves.
- Typed text looks like the text before the cursor, at the start of a node like the first letter, and
  instead of a selection like its first letter. The same is true for pasted text without a format of its
  own, an accepted end of a word, and the text of Shift+Tab.
- Text keeps its format when nodes are split and merged, and when it is moved or copied.
- Tags are not a way to make text bold in the editor: a typed `<b>` is text.
- Search and word completion see the text without tags.

How it is stored is described in [Tags](#tags), and protection from code in notes in
[Technology](#92-protection-from-code-in-notes).

### 5.10 Links to notes

Any text of a node can lead to another note of the same book. A link leads to the whole note, not to a
place in it. Links between books are not possible.

**Making a link.** Ctrl+K, or the menu, opens a window with the notes of the book in the order of the tree,
without the current one. Its field filters them: only the notes with this text in their names stay. At
first the field has the text selected in the note, because it is often the name of the note, and typing
replaces it. A button clears the field. Enter or a click makes the link, Escape or a click outside changes
nothing.

- The window opens for selected text of one node that has more than spaces. Without a selection it changes
  the note of the link at the cursor, and at first this note is selected in the list.
- A new link takes the place of the links in the selected text. Links are never inside each other.
- Making, changing and removing a link are undo steps.
- The window closes by itself when the text of the note is changed from outside.

**Opening a link.** A click with Ctrl, or Ctrl+Enter, shows the note in [its own tab](#62-tabs) and goes to
its text. The current note keeps its tab. A plain click only places the cursor.

- Ctrl+Enter opens the link at the cursor or in the selection, otherwise the closest one in the same
  node. Of two links at the same distance it is the first one.
- The name of the note is shown when the pointer is over the link.
- When the note does not exist any more, the user is told, and nothing else happens.

**Removing a link.** Ctrl+Shift+K, or the menu, makes the whole links that the selection touches a usual
text.

**Changing the text.**

- Typed or pasted text belongs to a link only when it has letters of the link on both sides. So the user
  goes on typing after a link without it.
- Links stay with their text when nodes are split and merged, and when text is moved, copied or made bold.
- A link that is pasted into a book without its note becomes a usual text.
- Renaming and moving a note do not change links to it: they have its id. The text of a link is never
  changed by the application.
- Links are underlined, so that they do not depend on their color.

### 5.11 Context menu

The right mouse button and the menu key, which macOS does not have, open a menu with actions for the text: bold text, and making,
opening and removing a link. They do the same as their keys. A press outside the selection moves the cursor
there first. Actions that have nothing to work with are disabled.

## 6. Interface

- **Left panel:** the tree of books and notes. Above it is a toolbar with save,
  undo, redo, search, focus mode and application settings. The second row has the name of the
  library folder and actions on books and notes, such as creating and renaming.
  The width of the panel can be changed with the mouse and the keyboard.
- **Main area on the right:** viewing and editing the current note.
- **Tabs:** a strip above the main area with notes that the user keeps at hand.

The interface is in English. The title bar has the name of the application and its version.

**Appearance.** There is a light and a dark appearance. By default the application follows the
system, and the user can choose one of them in the settings. The title bar of the window follows it
too. The window has the right background from its first frame.

- The contrast of text is at least 4.5, and of controls and the focus at least 3 (WCAG AA).
- No state is shown by color alone.
- In the high contrast mode of the system all colors come from the system, also in the note.
  Colors and pictures from the settings are not used then.
- Animations are short, and there are none when the system asks for reduced motion.

### 6.1 Book and note tree

Selecting a note opens it in the main area. Selecting a book shows its name and the
number of its notes.

| Key | Action |
|---|---|
| Up / Down, Home / End | Select another visible item. |
| Right | Expand the item. On an expanded one, go to its first child. |
| Left | Collapse the item. On a collapsed one, go to its parent. |
| Enter | Go to the text of the note. Expand or collapse a book. |
| Tab | Go to the text of the note, to the last place of the cursor. From a book, go to the next control of the window. |
| Ctrl+Enter | Open the note in [its own tab](#62-tabs) and go to its text. |
| Ctrl+S | Full save. |
| Ctrl+N | Create a note after the selected one, or at the end of the selected book. |
| Ctrl+Shift+N | Create a note nested into the selected one. |
| F2 | Rename. |
| Delete | Delete after a confirmation. |
| Ctrl+Up / Ctrl+Down | Move the note among its siblings. |
| Ctrl+Right | Nest the note into its previous sibling, as the last child. |
| Ctrl+Left | Move the note one level up, right after its parent. |

- Ctrl+S, Ctrl+F, Ctrl+N, Ctrl+Shift+N and Ctrl+, work everywhere in the window, on any keyboard
  layout.
- Unsaved notes, and books with changed names, order or nesting, have a mark. A collapsed item
  that hides unsaved notes has an empty one. A note that could not be written has a warning sign
  instead. The save button has a mark when there is anything to save, including deleted notes.
- When the application starts, the last opened note gets the focus, so the user can type at once.
- If the selected note disappears from the library, its book is selected.
- The same actions are in the context menu of the item. The toolbar has creating,
  renaming and deleting.
- A new book or note gets a default name, and its name is edited at once. Enter or a
  click outside accepts the name, Escape keeps the old one, and so does an empty name.
- Tab after the name of a note goes to its text, and so does Enter after the name of a new note. After
  the name of a book, and after renaming, Enter returns the focus to the tree.
- A shortcut that works everywhere accepts the name that is being typed.
- A key pressed right after a shortcut never gets into the note that had the focus before.
- Notes are also moved with the mouse: between other notes or into a note or the book.
  Holding a note over a collapsed one expands it. Escape cancels the move.
- Notes can be moved only within their book.
- Deleting a note deletes its nested notes. The confirmation tells how many. Then the next
  sibling is selected, otherwise the previous one, otherwise the parent.
- Missing and unreadable items have a visible mark, and the main area explains the
  problem. A book that cannot be read cannot be changed or deleted in the application.
- A failed action is reported in a message that stays until the user closes it.

### 6.2 Tabs

A note has one tab at most, and the current tab is always the note selected in the tree. There are
two kinds of tabs:

- The **temporary tab** shows what the user selects. The next selected note without a tab takes its
  place. There is one at most, and its name is in italics.
- A note gets **its own tab** only when the user asks for it: with Ctrl or the middle button and a
  click in the tree or on a search result, with Ctrl+Enter there, or from the context menu. A
  double click on the temporary tab, or its menu, makes it permanent. Such a tab stays until the user
  closes it.

So a plain click, the arrow keys in the tree, a search result and a new note never add tabs one by one,
and never replace a note that has its own. Editing does not make the temporary tab permanent, because
nothing is lost when another note takes its place.

- The strip appears together with the first permanent tab. Without such tabs the window looks as if
  there were no tabs at all.
- New tabs are added at the end, and the temporary one keeps its place, so the numbers for
  Ctrl+1…9 do not change by themselves.
- A tab is closed with Ctrl+W, the middle button, its button or its menu. The next tab becomes current,
  otherwise the previous one. The only tab becomes temporary instead: its note stays open, and the
  strip disappears. Ctrl+W never closes the window.
- Closing a tab does not close the note: its text goes on being written, and its undo history stays.
- A note returns to what the user left: the active node, the selection and the place on the
  screen, also in focus mode. This is true for every note opened since the start. After a restart only
  the active node is known, and it is in view.
- While a book is selected, no tab is current. The keys then start from the last one.
- Tabs are moved with the mouse along the strip. Escape cancels the move.
- A tab shows the same marks as the tree: unsaved, not written to disk, missing, unreadable. The
  mark gives its place to the button for closing under the pointer.
- Long names are cut, the full name with its path is shown under the pointer. The parent is added to
  equal names. When there is no place for all tabs, the strip is scrolled with the wheel, and
  the current tab is always brought into view.
- The tabs of deleted notes are closed. If a note disappears because of another program, its tab
  is hidden and comes back with the note. A note with text that is not on disk keeps its tab until the
  user has decided about the conflict.
- Tabs, their order and the current one are restored after a restart.

With the focus in the strip:

| Key | Action |
|---|---|
| Left / Right, Home / End | Show another tab. The focus stays in the strip. |
| Ctrl+Left / Ctrl+Right | Move the tab. |
| Enter, Space | Go to the text of the note. |
| Delete | Close the tab. |

## 7. Search

Search covers the whole library. Keep the library text in memory and scan it
linearly. Do not build an index unless measurements show that it is needed.

Measured on 1000 notes of 100 nodes (about 6 MB): one scan takes 2 to 4 ms, so there is no index.

- Ctrl+F or the button in the toolbar opens the search over the window.
- It covers the names of notes and the texts of nodes, including text that is not on disk yet.
- The query is found as a whole, as it is written, regardless of the case in any alphabet.
  Spaces around it are ignored.
- Names come first, then nodes in the order of the tree. A result shows the book, the notes
  above the found one, the name of the note, the parents of the node, and its text with the
  matches highlighted. Long text is cut around the first match.
- The first 100 results are shown. More are added when the user moves or scrolls to the end.

| Key | Action |
|---|---|
| Up / Down | Select another result. |
| Page Up / Page Down | Move the selection by several results. |
| Enter, or a click | Open the note at the found node, with the match selected. |
| Ctrl+Enter, or a click with Ctrl | The same in [its own tab](#62-tabs). |
| Escape, or a click outside | Return to the place where the user was. |

- A note found by its name opens at its last active node.
- The query and the selected result stay after closing. When the search is opened again, the
  query is selected, so typing replaces it, and Down with Enter opens the next result.
- The search closes when the application has a question about a conflict or the window closes.

## 8. Settings

- library path;
- appearance: as in the system, light, or dark;
- colors of the text, the background and the cursor, separately for each appearance;
- [background picture](#84-background-picture) and its strength, separately for each appearance;
- font and its size;
- cursor thickness;
- child indent in pixels;
- autosave delay;
- focus mode on / off;
- keyboard language marker on / off, and how many seconds after the last typing it appears;
- word completion on / off;
- text that Shift+Tab inserts: one line, ` => ` by default. Its spaces are kept. When it is empty, nothing is
  inserted.

Defaults and limits are in `src/shared/settings.ts`. A color or a font that is not set
follows the appearance of the application.

The colors belong to the note, the rest of the window follows the appearance. Colors chosen by the
user are never changed. The others are chosen so that they stay readable: on a dark background the
default text is light in any appearance. If the chosen colors have too little contrast, the
settings warn about it.

### 8.1 Settings panel

The settings open in place of the left panel with Ctrl+, or the button in the toolbar. The note
stays next to them and can be edited, so every change is seen at once on real text.

- Changes apply and are stored at once. There is no button for it.
- A number is applied while it is typed if it is within its limits. When the user leaves the field,
  a number outside the limits becomes the nearest one.
- A setting that differs from its default has a button that returns the default.
- The font is chosen from the fonts installed in the system.
- The settings are closed with the same key, with Escape inside them, or with the button. The focus
  returns to the note or to the tree, and the note stays where it was. Creating a note or a book
  closes them too, because its name is edited in the tree.

### 8.2 Changing the library

Another library is opened from the settings:

1. Everything in the current library is written to disk, and a running full save is finished. If
   something cannot be written, the library is not changed. Conflicts are decided first.
2. The folder is opened by the rules from [Opening a folder](#34-opening-a-folder).
3. Only then the new library replaces the old one. Undo history and the search query of the old one
   are dropped, because ids of notes may be the same in both. Tabs stay only for notes that the new
   library has too, for example when it is a copy.

Nothing can be edited meanwhile. After any failure or refusal the old library stays open. The user
is told the reason of a failure.

### 8.3 Storage

Settings are in `settings.json` in the user data folder of the application, outside the
library. The file is written as described in [Reliable writes](#41-reliable-writes).

The folder is `af-note-tree` in the folder of the system for data of applications, for example
`%APPDATA%` on Windows. Development uses `af-note-tree-development`. Versions up to 1.6.0 used the names
`AF Note Tree` and `AF Note Tree Development`: if only such a folder is there, it is renamed at the start.
If that fails, the application starts with default settings, and the previous folder stays as it was.

- A missing or invalid value gets its default, and a number outside its limits gets the
  nearest limit. Other values are kept.
- A damaged file never prevents startup. The defaults are used, the user is told about it,
  and a copy of the file is kept as `settings.damaged.json`.

`state.json` in the same folder has what the application remembers by itself: the last
opened note, the tabs, the last active node of each note, expanded books and notes, the panel width,
and the size and position of the window. Losing it is harmless, so its problems are not reported. If the remembered place of
the window is not on any screen, the window opens in the center.

The command line switch `--user-data-dir=<folder>` replaces the user data folder. Tests
must use it, so that they never touch real settings. Copies of the application with
different folders can run at the same time.

### 8.4 Background picture

The user can choose a picture that is repeated as tiles behind the text of the note. Usually it is a
texture, possibly half-transparent. Each appearance has its own one, or none.

**Where it is shown.** In the main area below the tabs, also when a book is selected there. The left
panel, the tabs, the search, the settings and dialogs stay without it. The background color is seen
through its transparent parts. In high contrast mode there is no picture.

- One pixel of the picture is one pixel of the screen, at any scale of Windows. So a texture stays
  sharp, and the joints between tiles cannot be seen. The accepted cost: on a screen with a larger
  scale the same texture looks finer.
- The first tile begins at the left edge of the main area and at the top of the note. The picture
  keeps its place relative to the text while typing, in focus mode and when tabs are switched. It
  goes on under the scroll bar.
- The strength is from 1 to 100 percent, 100 by default. A weaker picture lets the background color
  through, so an opaque one can be softened too. Another picture keeps the strength, removing the
  picture resets it.
- On a picture the selection and the lines of the tree are stronger than on a plain background.
- A picture is loaded before the note is shown, so the plain background does not flash. The note
  waits for it 0.3 seconds at most.

**Readable text.** Default colors are chosen for the average color of the picture over the background
color: on a dark picture the default text is light. The average can hide dark and light places, so the
warning in the settings looks at the picture in 16 × 16 parts, and tells on which share of them the
contrast of the text is too low.

**Files.** The main process shows the system dialog, checks the file and copies it to the folder
`backgrounds` next to `settings.json`. The original file is not needed any more.

- PNG, JPEG and WebP, found out by the content and not by the extension. Up to 20 MB and up to 4096
  pixels on each side, so that scrolling stays smooth. Animated and damaged pictures are refused with
  the reason.
- The name of the copy is made from its content (SHA-256), so equal names do not clash, and a damaged
  copy is found out when it is read. The settings have this name, the original name for the user, and
  the average color.
- The copy is [written reliably](#41-reliable-writes). Then the picture is decoded, then the setting
  changes, and the old copy is removed last. An interrupted change leaves either the old picture or
  the new one.
- A copy is removed only when neither the settings in memory nor `settings.json` need it. What was
  left by an interrupted change is removed after the next start. Nothing is removed then if
  `settings.json` is missing or damaged. Other files in the folder are never touched.
- If the copy is missing or damaged, notes open with the plain background, and the settings say so.
- The page never gets a path. It loads pictures by the names of the copies from `app://backgrounds/`,
  and the main process gives nothing else from there.
- Pictures never delay saving: copying has its own queue, and closing does not wait for it.

## 9. Technology

- Electron, TypeScript, Angular.
- System git, called as an external process.
- The editor core (tree model, commands, undo) is our own plain TypeScript with no
  dependency on Angular, Electron or the DOM. Do not use ProseMirror, Lexical or
  similar editor frameworks.
- CSS cannot set cursor thickness, so the application draws the cursor itself.
- Windows gets an installer for the current user. Linux gets an AppImage and a `.deb` package, for x64.
  macOS gets a disk image for Apple silicon and another one for Intel. None of them is signed with a
  certificate. The program for macOS has a signature without an identity, because Apple silicon does not
  start programs without any. The licenses of the application, Electron, Chromium and the bundled
  packages are in the folder of the program, and on macOS in the folder of its resources.
- Files and folders of the application have names in lower case without spaces: `af-note-tree.exe`, the
  folder of the program, `af-note-tree.app`, the installers, the user data folder. Files that come from
  Electron keep their names. The name for people is “AF Note Tree”: in windows, shortcuts, menus and the
  installer.
- The installer for Windows moves a program that is in the folder `AF Note Tree`, used up to version
  1.6.0, to the folder `af-note-tree` next to it. A silent installation keeps the previous folder.
- On macOS the application has a menu, because Cmd+C, Cmd+V and Cmd+Q work only through it. The menu
  cannot reload the page: that would lose the text that is not written yet. All other shortcuts use
  Ctrl, as on other systems. Only a click uses Cmd instead, because macOS takes a click with Ctrl for a
  right click. On Windows and Linux there is no menu.
- The icon is drawn in `build/icon.svg` and, for sizes up to 40 pixels, in
  `build/icon-small.svg`. It is the sign of the start screen.

### 9.1 Language of the keyboard

Windows does not report the layout to a web page: `navigator.keyboard.getLayoutMap()` always describes
the English layout. So the main process finds it out, without native code and dependencies:

- Windows sends `WM_INPUTLANGCHANGE` to the window when the layout is switched, and when the window
  becomes active after a switch in another program. `BrowserWindow.hookWindowMessage` receives it. The
  new language is on the screen in less than 20 ms, and nothing has to be asked again and again.
- There is no message about the layout from before the window was opened. It is asked once from Windows
  PowerShell, which is a part of Windows. This takes about 0.2 seconds in a separate process and does
  not happen when the marker is off. If PowerShell is forbidden, the marker appears after the first
  switch.

This code is behind the interface `KeyboardLanguageSource`. Other systems have no marker yet.

Rejected ways, measured with Electron 45:

| Way | Why not |
|---|---|
| `koffi`, a package for calling system libraries | A runtime dependency with a native file of 1.5 MB. Works well: 5 ms to load. |
| Native module of our own | A C++ compiler for every developer. Works well: 0.1 MB, 1 ms to load. |
| Helper program of our own | One more unsigned program in the installer. |
| PowerShell that runs all the time | About 70 MB of memory. |

### 9.2 Protection from code in notes

Files of notes may come from other people and programs, and so does the clipboard. Nothing in them may
run as code or change the page. Removing tags is not the protection: it is easy to miss something there.
The protection is that text of notes is never read as HTML.

- The core turns a line into plain text, ranges of bold characters, and links with ids of notes. There is
  no HTML in memory.
- An id of a note is the only address that a link can have. It is checked by its form while the text is
  read, from a file and from the clipboard. Then it is only looked up among the notes of the current book:
  it never becomes an address of a page or a path of a file.
- The page makes text nodes, `<b>` and `<a>` elements without attributes from them. An `<a>` without `href`
  leads nowhere, so the browser has nothing to open. Ways to make HTML from a
  string, such as `innerHTML`, are forbidden by ESLint, and in the application by Trusted Types.
- The content security policy allows only the scripts of the application, and no inline ones.
- The page has no access to Node.js, cannot open other pages, and its process is in a sandbox.
- What is left after removing tags is not read again, so `<scr<b></b>ipt>` becomes text and not a tag.
- The time of reading grows with the length of the text only linearly, whatever is written there.

## Open questions

None at the moment. Add new ones here, each with a proposal.
