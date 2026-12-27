import { describe, expect, it } from 'vitest';

import type { WindowState } from '../shared/settings';
import { fitWindowState } from './window-placement';

const primaryArea = { x: 0, y: 0, width: 1920, height: 1040 };
const leftArea = { x: -1280, y: 0, width: 1280, height: 984 };

const windowState: WindowState = {
  width: 1000,
  height: 700,
  position: { x: -1200, y: 50 },
  isMaximized: false,
};

describe('fitWindowState', () => {
  it('keeps a window that is on a connected screen', () => {
    expect(fitWindowState(windowState, [primaryArea, leftArea])).toEqual(windowState);
  });

  it('centers a window whose screen is gone and keeps its size', () => {
    expect(fitWindowState(windowState, [primaryArea])).toEqual({ ...windowState, position: null });
  });

  it.each([
    { x: 1900, y: 100 },
    { x: 100, y: 1030 },
    { x: 100, y: -200 },
  ])('centers a window that cannot be grabbed at %j', (position) => {
    expect(fitWindowState({ ...windowState, position }, [primaryArea]).position).toBeNull();
  });

  it('keeps the size within the screen and above the minimum', () => {
    const largeWindow = { ...windowState, width: 5000, height: 210, position: null };

    expect(fitWindowState(largeWindow, [primaryArea])).toMatchObject({ width: 1920, height: 400 });
  });
});
