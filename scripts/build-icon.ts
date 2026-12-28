import * as fs from 'node:fs/promises';

import { app, BrowserWindow } from 'electron';

/** Sizes that Windows uses at the scales from 100 % to 400 %. */
const smallSizes = [16, 20, 24, 32, 40];
const largeSizes = [48, 64, 96, 128, 256];

const headerSize = 6;
const directoryEntrySize = 16;
const bitmapHeaderSize = 40;

/** Programs that make installers understand PNG only from this size. */
const pngSize = 256;

/** The largest size that macOS uses. The packager makes the other sizes for macOS and Linux. */
const commonIconSize = 1024;

interface IconImage {
  size: number;
  data: Buffer;
}

/** Draws the image with the browser engine of Electron, so no other tools are needed. */
async function renderImage(
  browserWindow: BrowserWindow,
  sourcePath: string,
  size: number,
): Promise<IconImage> {
  const source = await fs.readFile(sourcePath, 'base64');
  const { png, pixels } = (await browserWindow.webContents.executeJavaScript(`
    (async () => {
      const image = new Image(${size}, ${size});
      image.src = 'data:image/svg+xml;base64,${source}';
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = ${size};
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0, ${size}, ${size});
      return {
        png: canvas.toDataURL('image/png').replace(/^.*,/, ''),
        pixels: [...context.getImageData(0, 0, ${size}, ${size}).data],
      };
    })()
  `)) as { png: string; pixels: number[] };

  return {
    size,
    data: size >= pngSize ? Buffer.from(png, 'base64') : createBitmap(Buffer.from(pixels), size),
  };
}

/** The pixels go from top to bottom as red, green, blue and alpha. */
function createBitmap(pixels: Buffer, size: number): Buffer {
  const header = Buffer.alloc(bitmapHeaderSize);
  header.writeUInt32LE(bitmapHeaderSize, 0);
  header.writeInt32LE(size, 4);
  // The height counts the transparency mask too.
  header.writeInt32LE(size * 2, 8);
  header.writeUInt16LE(1, 12);
  header.writeUInt16LE(32, 14);

  // A bitmap has blue first and goes from bottom to top.
  for (let i = 0; i < pixels.length; i += 4) {
    const red = pixels.readUInt8(i);
    pixels.writeUInt8(pixels.readUInt8(i + 2), i);
    pixels.writeUInt8(red, i + 2);
  }

  const rowLength = size * 4;
  const rows: Buffer[] = [];

  for (let i = size - 1; i >= 0; i--) {
    rows.push(pixels.subarray(i * rowLength, (i + 1) * rowLength));
  }

  // The mask is not used for images with an alpha channel, but its place is required.
  const mask = Buffer.alloc(Math.ceil(size / 32) * 4 * size);

  return Buffer.concat([header, ...rows, mask]);
}

function createIcon(images: readonly IconImage[]): Buffer {
  const header = Buffer.alloc(headerSize + directoryEntrySize * images.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let dataOffset = header.length;

  for (const [i, { size, data }] of images.entries()) {
    const entryOffset = headerSize + directoryEntrySize * i;
    // Zero means 256.
    header.writeUInt8(size % 256, entryOffset);
    header.writeUInt8(size % 256, entryOffset + 1);
    header.writeUInt16LE(1, entryOffset + 4);
    header.writeUInt16LE(32, entryOffset + 6);
    header.writeUInt32LE(data.length, entryOffset + 8);
    header.writeUInt32LE(dataOffset, entryOffset + 12);
    dataOffset += data.length;
  }

  return Buffer.concat([header, ...images.map((image) => image.data)]);
}

async function buildIcon(): Promise<void> {
  await app.whenReady();
  const browserWindow = new BrowserWindow({ show: false });
  await browserWindow.loadURL('about:blank');
  const images: IconImage[] = [];

  for (const size of smallSizes) {
    images.push(await renderImage(browserWindow, 'build/icon-small.svg', size));
  }

  for (const size of largeSizes) {
    images.push(await renderImage(browserWindow, 'build/icon.svg', size));
  }

  await fs.writeFile('build/icon.ico', createIcon(images));

  const commonIcon = await renderImage(browserWindow, 'build/icon.svg', commonIconSize);
  await fs.writeFile('build/icon.png', commonIcon.data);
}

buildIcon()
  .then(() => app.exit(0))
  .catch((error: unknown) => {
    console.error(error);
    app.exit(1);
  });
