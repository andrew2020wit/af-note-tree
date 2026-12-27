import type { BackgroundPicture } from '../../../shared/settings';

/** jsdom does not load pictures. Those whose names are given here cannot be decoded. */
export function stubPictureLoading(brokenFileNames: ReadonlySet<string> = new Set()): void {
  HTMLImageElement.prototype.decode = function (this: HTMLImageElement) {
    return brokenFileNames.has(this.src.split('/').at(-1) ?? '')
      ? Promise.reject(new Error('The picture cannot be decoded'))
      : Promise.resolve();
  };
}

/** The digit makes the name of the copy. */
export function createPicture(
  digit: number,
  { originalName = `Paper ${digit}.png`, averageColor = '#80604020' } = {},
): BackgroundPicture {
  return { fileName: `${String(digit).repeat(32)}.png`, originalName, averageColor };
}
