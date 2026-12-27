import { crc32, deflateSync } from 'node:zlib';

/** Real pictures of 5 × 3 pixels, made by Chromium. */
export const smallPictures = {
  jpeg: decode(
    '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABsSFBcUERsXFhceHBsgKEIrKCUlKFE6PTBCYFVlZF9VXVtqeJmBanGQc1tdhbWGkJ6jq62rZ4C8ybqmx5moq6T/2wBDARweHigjKE4rK06kbl1upKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKT/wAARCAADAAUDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAT/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCMAdXf/9k=',
  ),
  webpLossy: decode(
    'UklGRjQAAABXRUJQVlA4ICgAAABwAQCdASoFAAMABABoJaACdAFAAAD+6Di64ubIij/4hz+tv+5TWIAA',
  ),
  webpLossless: decode('UklGRh4AAABXRUJQVlA4TBEAAAAvBIAAAAdQlCIXpf+BiOh/AAA='),
  webpExtended: decode(
    'UklGRlgAAABXRUJQVlA4WAoAAAAQAAAABAAAAgAAQUxQSAoAAAABB1DAiAhERP8DVlA4ICgAAABwAQCdASoFAAMABABoJaACdAFAAAD+6Di64ubIij/4hz+tv+5TWIAA',
  ),
};

/** Red, green, blue and opacity from 0 to 255. */
type Pixel = readonly [number, number, number, number];

export function createPng(
  width: number,
  height: number,
  getPixel: (x: number, y: number) => Pixel = () => [0, 0, 0, 255],
): Buffer {
  const rows = Array.from({ length: height }, (_, y) => {
    const pixels = Array.from({ length: width }, (_, x) => getPixel(x, y));

    // Every row begins with the number of its filter.
    return Buffer.from([0, ...pixels.flat()]);
  });

  return Buffer.concat([
    createPngStart(width, height),
    createPngChunk('IDAT', deflateSync(Buffer.concat(rows))),
    createPngChunk('IEND'),
  ]);
}

/** Only the beginning, with the size and without pixels. */
export function createPngStart(width: number, height: number): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  // 8 bits for each channel, colors with opacity.
  header.set([8, 6], 8);

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    createPngChunk('IHDR', header),
  ]);
}

export function createPngChunk(name: string, data: Buffer = Buffer.alloc(0)): Buffer {
  const content = Buffer.concat([Buffer.from(name, 'latin1'), data]);
  const length = Buffer.alloc(4);
  const checksum = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  checksum.writeUInt32BE(crc32(content));

  return Buffer.concat([length, content, checksum]);
}

function decode(text: string): Buffer {
  return Buffer.from(text, 'base64');
}
