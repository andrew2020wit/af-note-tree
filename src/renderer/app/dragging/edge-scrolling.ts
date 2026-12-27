const edgeHeight = 12;
const smallestStep = 2;
const largestStep = 30;

/**
 * How far to scroll in one frame while the pointer is held at the top or bottom edge of an
 * area, or outside it: the further, the faster. Zero in the middle of the area.
 */
export function findScrollStep(area: HTMLElement, y: number): number {
  const { top, bottom } = area.getBoundingClientRect();
  const distanceAbove = top + edgeHeight - y;
  const distanceBelow = y - (bottom - edgeHeight);
  const distance = Math.max(distanceAbove, distanceBelow);

  if (distance <= 0) {
    return 0;
  }

  const step = Math.min(smallestStep + distance / 4, largestStep);

  return distanceAbove > 0 ? -step : step;
}
