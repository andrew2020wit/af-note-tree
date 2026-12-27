import { ScrollPosition } from './scroll-position';

const windowHeight = 100;

describe('ScrollPosition', () => {
  let scrollArea: HTMLElement;
  let scrollBarSurface: HTMLElement;
  let spaceAbove: HTMLElement;
  let spaceBelow: HTMLElement;

  function create(contentHeight: number): ScrollPosition {
    scrollArea = document.createElement('div');
    scrollBarSurface = document.createElement('div');
    spaceAbove = document.createElement('div');
    spaceBelow = document.createElement('div');
    const content = document.createElement('div');
    vi.spyOn(scrollArea, 'clientHeight', 'get').mockReturnValue(windowHeight);
    vi.spyOn(content, 'offsetHeight', 'get').mockReturnValue(contentHeight);

    return new ScrollPosition(scrollArea, scrollBarSurface, content, spaceAbove, spaceBelow);
  }

  /** Space above, scroll bar, space below. */
  function describePage(): string {
    const [above, below] = [spaceAbove, spaceBelow].map(({ style }) => style.height || '0px');

    return `${above} ${scrollArea.scrollTop} ${below}`;
  }

  it('adds space only when the note is not long enough', () => {
    const scrollPosition = create(300);

    scrollPosition.set(190);
    expect(describePage()).toBe('0px 190 0px');

    scrollPosition.set(230);
    expect(describePage()).toBe('0px 230 32px');

    scrollPosition.set(-40);
    expect(describePage()).toBe('40px 0 0px');
    expect(scrollPosition.get()).toBe(-40);
  });

  it('keeps the background picture together with the note', () => {
    const scrollPosition = create(300);
    const getOffsets = (): string[] =>
      [scrollArea, scrollBarSurface].map((element) => element.style.backgroundPositionY);

    scrollPosition.set(190);
    expect(getOffsets()).toEqual(['', '-190px']);

    scrollPosition.set(-40);
    expect(getOffsets()).toEqual(['40px', '40px']);

    scrollArea.scrollTop = 30;
    scrollPosition.moveScrollBarSurface();
    expect(getOffsets()).toEqual(['40px', '10px']);
    scrollPosition.removeHiddenSpace();
    expect(getOffsets()).toEqual(['10px', '10px']);
  });

  it('removes space that the user has scrolled away', () => {
    const scrollPosition = create(300);
    scrollPosition.set(-40);
    scrollArea.scrollTop = 30;
    scrollPosition.removeHiddenSpace();
    expect(describePage()).toBe('10px 0 0px');

    scrollArea.scrollTop = 60;
    scrollPosition.removeHiddenSpace();
    expect(describePage()).toBe('0px 50 0px');
  });
});
