# Video guide

A short silent video with captions: what AF Note Tree is and how to start using it. It shows the real
packaged application with demo notes. The published video is [docs/video-guide.mp4](../docs/video-guide.mp4).

## Scenes

| Chapter | What happens |
|---|---|
| Title | name and one sentence about the application |
| First start | choosing an empty folder for the library |
| Books and notes | new book, new note, Enter goes to the text |
| Editing | lines with Enter, nesting with Tab and Shift+Tab |
| Moving | selecting a line with Shift and arrows, dragging it, undo and redo |
| Books and notes | a cut to a library with several books, nested notes |
| Focus mode | F8 in a long note, moving between branches, F8 again |
| Tabs | two notes in their own tabs, Ctrl+Tab |
| Search | Ctrl+F, a phrase from three notes, opening a result |
| Saving | an edit, its dot, Ctrl+S, plain text files |
| Settings | font size, background picture, dark appearance |
| Title | where to find the application |

Left out on purpose: the mark of the keyboard language (it shows the keyboard of whoever records),
conflicts with other programs, and choosing a font or a color, whose lists are windows of the system.

## Recording

```shell
npm run package:folder    # after any change of the application
npm run record:video
```

`ffmpeg` with `libx264` and `libass` must be in `PATH`. The result is
`video/output/af-note-tree-guide.en.mp4`, which git ignores. To publish it, copy it over
`docs/video-guide.mp4`. To change only the look of the captions, run
`node video/record-video.ts --assemble-only`, which uses the frames of the last recording.

- `scenes.ts` drives the application like the end-to-end tests do, with temporary folders and its own
  settings. The clipboard and the real mouse are not used.
- `video-recorder.ts` takes a screenshot of the page after every step and gives it a time in the video.
  The speed of the computer does not matter, and other windows cannot get into the video. Screenshots
  have no mouse cursor, so the recorder draws one.
- The system dialog for choosing a folder or a picture is not shown: its answer is given at once.
- `video-assembly.ts` joins the screenshots and draws the captions under the application.

The recording stops with an error if the application does not do what the scene expects.

## Translations

Add an object to `textsByLanguage` in `texts.ts` and run
`node video/record-video.ts --language=<code>`. A caption stays on the screen for as long as its text
needs. Keep it within one row, about 80 characters.

## Limits of GitHub

Checked in December 2026 in
[Attaching files](https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/attaching-files):
an attached video may have 10 MB on a free plan, in MP4, MOV or WebM, and H.264 is recommended.
A readme shows a player only for an attached video, with its address alone on a line. A video file in
the repository or in a release is only a link. The project keeps the video in the repository anyway, next
to the rest of the documentation.
