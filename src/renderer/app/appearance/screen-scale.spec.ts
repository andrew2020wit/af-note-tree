import { TestBed } from '@angular/core/testing';

import { ScreenScale } from './screen-scale';

describe('ScreenScale', () => {
  let mediaQueries: { query: string; eventTarget: EventTarget }[];

  function changeScale(scale: number): void {
    vi.stubGlobal('devicePixelRatio', scale);
    mediaQueries.at(-1)?.eventTarget.dispatchEvent(new Event('change'));
  }

  beforeEach(() => {
    mediaQueries = [];
    vi.stubGlobal('devicePixelRatio', 1);
    vi.stubGlobal('matchMedia', (query: string) => {
      const eventTarget = new EventTarget();
      mediaQueries.push({ query, eventTarget });

      return eventTarget;
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('follows every change of the scale', () => {
    const screenScale = TestBed.inject(ScreenScale);
    expect(screenScale.scale()).toBe(1);

    changeScale(1.25);
    expect(screenScale.scale()).toBe(1.25);
    changeScale(1.5);
    expect(screenScale.scale()).toBe(1.5);
    expect(mediaQueries.map(({ query }) => query)).toEqual([
      '(resolution: 1dppx)',
      '(resolution: 1.25dppx)',
      '(resolution: 1.5dppx)',
    ]);
  });
});
