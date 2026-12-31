# AF Note Tree

A desktop application for text notes organized as a tree, where each note is itself a
tree of short text lines. Notes are stored as plain text files with git history.

**Status:** version 1.7.0 for Windows, Linux and macOS. Installers are on the [releases page](https://github.com/andrew2020wit/af-note-tree/releases).

The application is fully tested on Windows. On Linux and macOS it is tested only by automated tests.

## Documentation

- [Video guide](docs/video-guide.mp4): a tour of the application in under two and a half minutes, with
  captions and no sound
- [User guide](docs/user-guide.md), also in [Ukrainian](docs/user-guide.uk.md) and
  [Russian](docs/user-guide.ru.md)
- [Changelog](changelog.md): what changed in each version
- [Specification](docs/spec.md): behavior, data formats, technical decisions
- [Instructions for agents](AGENTS.md)

## Development

Requires Node.js 24.15+ or 26+, and git.

```shell
npm install
npm start          # run in development mode
npm run check      # type checks, linter, formatting, tests
npm run test:e2e   # end-to-end tests of the packaged application
npm run package    # build the installers for the current system into release/
```

## License

MIT
