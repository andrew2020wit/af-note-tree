import { describe, expect, it } from 'vitest';

import { readPictureDetails } from './picture-format';
import { createPng, createPngChunk, createPngStart, smallPictures } from './testing/test-pictures';

describe('readPictureDetails', () => {
  it('finds the format and the size of still pictures', () => {
    const size = { width: 5, height: 3, isAnimated: false, isComplete: true };

    expect(readPictureDetails(createPng(5, 3))).toEqual({ format: 'png', ...size });
    expect(readPictureDetails(smallPictures.jpeg)).toEqual({ format: 'jpg', ...size });
    expect(readPictureDetails(smallPictures.webpLossy)).toEqual({ format: 'webp', ...size });
    expect(readPictureDetails(smallPictures.webpLossless)).toEqual({ format: 'webp', ...size });
    expect(readPictureDetails(smallPictures.webpExtended)).toEqual({ format: 'webp', ...size });
  });

  it('finds animations', () => {
    const png = Buffer.concat([
      createPngStart(5, 3),
      createPngChunk('tEXt', Buffer.from('any')),
      createPngChunk('acTL', Buffer.alloc(8)),
      createPngChunk('IDAT'),
    ]);
    const webp = Buffer.from(smallPictures.webpExtended);
    webp.writeUInt8(webp.readUInt8(20) | 0b10, 20);

    expect(readPictureDetails(png)?.isAnimated).toBe(true);
    expect(readPictureDetails(webp)?.isAnimated).toBe(true);
  });

  it.each(Object.entries({ png: createPng(5, 3), ...smallPictures }))(
    'does not fail on any beginning of a %s file',
    (_name, picture) => {
      for (let length = 0; length < picture.length; length++) {
        const details = readPictureDetails(picture.subarray(0, length));

        expect([5, undefined]).toContain(details?.width);
        expect(details?.isComplete ?? false).toBe(false);
      }
    },
  );

  it.each([
    ['text', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" />')],
    ['a GIF', Buffer.from('R0lGODlhAQABAAAAACw=', 'base64')],
    ['another RIFF file', Buffer.from('RIFF\0\0\0\0WAVEfmt \0\0\0\0\0\0\0\0\0\0\0\0')],
    ['a picture without pixels', Buffer.concat([createPngStart(0, 3), createPngChunk('IDAT')])],
    ['nothing', Buffer.alloc(0)],
  ])('rejects %s', (_name, content) => {
    expect(readPictureDetails(content)).toBeNull();
  });
});
