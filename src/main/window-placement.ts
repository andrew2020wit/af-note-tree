import type { WindowState } from '../shared/settings';

export interface ScreenArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const minimumWindowWidth = 640;
export const minimumWindowHeight = 400;

/** How much of the window must be on a screen, so that the user can grab and move it. */
const minimumVisibleWidth = 100;
const minimumVisibleHeight = 40;

/**
 * Adapts the remembered window to the current screens: a monitor may have been disconnected
 * or its resolution changed.
 */
export function fitWindowState(
  windowState: WindowState,
  screenAreas: readonly ScreenArea[],
): WindowState {
  const { position } = windowState;
  const screenArea = position && screenAreas.find((area) => isReachable(windowState, area));
  const sizeLimit = screenArea ?? screenAreas[0];

  return {
    width: fitSize(windowState.width, minimumWindowWidth, sizeLimit?.width),
    height: fitSize(windowState.height, minimumWindowHeight, sizeLimit?.height),
    position: screenArea ? position : null,
    isMaximized: windowState.isMaximized,
  };
}

function fitSize(size: number, minimum: number, maximum = Infinity): number {
  return Math.round(Math.max(Math.min(size, maximum), minimum));
}

/** The title bar is at the top, so the top edge must be inside the area. */
function isReachable({ position, width }: WindowState, area: ScreenArea): boolean {
  if (!position) {
    return false;
  }

  const visibleWidth =
    Math.min(position.x + width, area.x + area.width) - Math.max(position.x, area.x);

  return (
    visibleWidth >= minimumVisibleWidth &&
    position.y >= area.y &&
    position.y <= area.y + area.height - minimumVisibleHeight
  );
}
