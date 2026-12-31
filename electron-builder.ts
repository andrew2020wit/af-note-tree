import process from 'node:process';

import type { Configuration } from 'electron-builder';

/** Next to the program, where the licenses of Electron and Chromium are placed too. */
const licenses = [
  { from: 'LICENSE', to: 'license.txt' },
  { from: 'dist/renderer/3rdpartylicenses.txt', to: 'licenses.packages.txt' },
];

/**
 * Names of files and folders are in lower case and without spaces. The name for people is
 * “AF Note Tree”.
 *
 * This file must not be called `electron-builder.js`: Windows looks for commands in the current folder
 * first, and would run it instead of the program with the same name.
 */
const configuration: Configuration = {
  appId: 'com.af-note-tree.app',
  // The `.deb` package names its folder in `/opt` after the product, and there is no other option for it.
  productName: process.platform === 'linux' ? 'af-note-tree' : 'AF Note Tree',
  // Also the name of the application on macOS and of the folder of the program on Windows.
  executableName: 'af-note-tree',
  copyright: 'Copyright © 2026 Andrew Faurash',
  directories: {
    output: 'release',
    buildResources: 'build',
  },
  files: ['dist/**', '!dist/**/*.map', '!dist/renderer/3rdpartylicenses.txt', 'package.json'],
  npmRebuild: false,
  toolsets: {
    // The default one makes an AppImage that needs FUSE 2, which new systems do not have, and always
    // starts it without the sandbox.
    appimage: '1.0.3',
  },
  win: {
    target: 'nsis',
    // Made from build/icon.svg and build/icon-small.svg by `npm run build:icon`.
    icon: 'build/icon.ico',
    extraFiles: licenses,
  },
  // See also build/installer.nsh.
  nsis: {
    artifactName: 'af-note-tree-setup-${version}.${ext}',
    oneClick: false,
    perMachine: false,
    allowToChangeInstallationDirectory: true,
  },
  linux: {
    target: ['AppImage', 'deb'],
    icon: 'build/icon.png',
    category: 'Office',
    desktop: { entry: { Name: 'AF Note Tree' } },
    // The window finds its icon by `desktopName` in package.json, so the file must have the same name.
    syncDesktopName: true,
    artifactName: 'af-note-tree-${version}-${arch}.${ext}',
    // Otherwise the package needs an email of the author.
    maintainer: 'Andrew Faurash',
    extraFiles: licenses,
  },
  deb: {
    recommends: ['git'],
  },
  mac: {
    target: [{ target: 'dmg', arch: ['arm64', 'x64'] }],
    icon: 'build/icon.png',
    category: 'public.app-category.productivity',
    artifactName: 'af-note-tree-${version}-${arch}.${ext}',
    // There is no certificate. Computers with Apple silicon start only signed programs, and a signature
    // without an identity is enough for them. It does not work with the hardened runtime.
    identity: '-',
    hardenedRuntime: false,
    // The signature allows other files only among the resources.
    extraResources: licenses,
  },
};

export default configuration;
