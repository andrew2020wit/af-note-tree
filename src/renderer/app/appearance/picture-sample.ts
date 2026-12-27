/** What a picture looks like from afar: the colors of its parts in the form `#rrggbbaa`. */
export interface PictureSample {
  averageColor: string;
  partColors: string[];
}

/** The pixels are given as red, green, blue and opacity from 0 to 255. */
export function createPictureSample(pixels: ArrayLike<number>): PictureSample {
  const parts = Array.from({ length: Math.floor(pixels.length / 4) }, (_, i) =>
    [0, 1, 2, 3].map((channelIndex) => pixels[i * 4 + channelIndex] ?? 0),
  );

  return { averageColor: formatColor(getAverage(parts)), partColors: parts.map(formatColor) };
}

/** Transparent pixels have no color, so the others count according to their opacity. */
function getAverage(parts: readonly number[][]): number[] {
  const sums = [0, 0, 0];
  let opacitySum = 0;

  for (const part of parts) {
    const opacity = part[3] ?? 0;
    opacitySum += opacity;
    sums.forEach((sum, i) => (sums[i] = sum + (part[i] ?? 0) * opacity));
  }

  return opacitySum === 0
    ? [0, 0, 0, 0]
    : [...sums.map((sum) => sum / opacitySum), opacitySum / parts.length];
}

function formatColor(channels: readonly number[]): string {
  return `#${channels.map((channel) => Math.round(channel).toString(16).padStart(2, '0')).join('')}`;
}
