export type PictureFormat = 'png' | 'jpg' | 'webp';

export interface PictureDetails {
  format: PictureFormat;
  width: number;
  height: number;
  isAnimated: boolean;
  /** Browsers show the beginning of a file that is cut off, without an error. */
  isComplete: boolean;
}

const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const jpegSignature = Buffer.from([0xff, 0xd8, 0xff]);
const jpegEnd = Buffer.from([0xff, 0xd9]);

/**
 * Finds out the format and the size by the content, without decoding the picture. Returns null
 * when the content is not a picture in a supported format.
 */
export function readPictureDetails(content: Buffer): PictureDetails | null {
  try {
    const details = readPng(content) ?? readJpeg(content) ?? readWebp(content);

    return details && details.width > 0 && details.height > 0 ? details : null;
  } catch (error) {
    // The content ends too early.
    if (error instanceof RangeError) {
      return null;
    }

    throw error;
  }
}

function readPng(content: Buffer): PictureDetails | null {
  if (!content.subarray(0, 8).equals(pngSignature) || readName(content, 12) !== 'IHDR') {
    return null;
  }

  return {
    format: 'png',
    width: content.readUInt32BE(16),
    height: content.readUInt32BE(20),
    ...findPngParts(content),
  };
}

function findPngParts(content: Buffer): Pick<PictureDetails, 'isAnimated' | 'isComplete'> {
  let position = pngSignature.length;
  let isAnimated = false;

  while (position + 12 <= content.length) {
    const name = readName(content, position + 4);
    isAnimated ||= name === 'acTL';

    if (name === 'IEND') {
      return { isAnimated, isComplete: true };
    }

    // The length does not count itself, the name and the checksum.
    position += content.readUInt32BE(position) + 12;
  }

  return { isAnimated, isComplete: false };
}

function readJpeg(content: Buffer): PictureDetails | null {
  if (!content.subarray(0, 3).equals(jpegSignature)) {
    return null;
  }

  let position = 2;

  while (content.readUInt8(position) === 0xff) {
    const marker = content.readUInt8(position + 1);

    if (marker === 0xff) {
      // Any number of these bytes may be before a marker.
      position++;
    } else if (isJpegFrame(marker)) {
      return {
        format: 'jpg',
        width: content.readUInt16BE(position + 7),
        height: content.readUInt16BE(position + 5),
        isAnimated: false,
        // A small preview before the picture has its own end.
        isComplete: content.lastIndexOf(jpegEnd) > position,
      };
    } else {
      position += content.readUInt16BE(position + 2) + 2;
    }
  }

  return null;
}

/** Markers from C0 to CF start a frame, except for three that define tables and extensions. */
function isJpegFrame(marker: number): boolean {
  return marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
}

function readWebp(content: Buffer): PictureDetails | null {
  if (readName(content, 0) !== 'RIFF' || readName(content, 8) !== 'WEBP') {
    return null;
  }

  // The size does not count itself and the name before it.
  const isComplete = content.readUInt32LE(4) + 8 <= content.length;
  const createDetails = (width: number, height: number, isAnimated = false): PictureDetails => ({
    format: 'webp',
    width,
    height,
    isAnimated,
    isComplete,
  });

  switch (readName(content, 12)) {
    case 'VP8 ':
      return createDetails(content.readUInt16LE(26) & 0x3fff, content.readUInt16LE(28) & 0x3fff);
    case 'VP8L': {
      const bits = content.readUInt32LE(21);

      return createDetails((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
    }
    case 'VP8X':
      return createDetails(
        content.readUIntLE(24, 3) + 1,
        content.readUIntLE(27, 3) + 1,
        (content.readUInt8(20) & 0b10) !== 0,
      );
    default:
      return null;
  }
}

function readName(content: Buffer, position: number): string {
  if (position + 4 > content.length) {
    throw new RangeError('The content ends too early');
  }

  return content.toString('latin1', position, position + 4);
}
