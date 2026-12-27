/** In pixels. */
const roundingReserve = 2;

/**
 * The scroll position of a note, counted from its top. Unlike the position of the scroll bar,
 * it can be set to any value: empty space is added above or below the note when its text is
 * not long enough. This lets the active node stay in place when nodes around it are hidden.
 */
export class ScrollPosition {
  private readonly scrollArea: HTMLElement;
  private readonly scrollBarSurface: HTMLElement;
  private readonly content: HTMLElement;
  private readonly spaceAbove: HTMLElement;
  private readonly spaceBelow: HTMLElement;
  private heightAbove = 0;
  private heightBelow = 0;

  /** The spaces are empty elements before and after the content of the scroll area. */
  constructor(
    scrollArea: HTMLElement,
    scrollBarSurface: HTMLElement,
    content: HTMLElement,
    spaceAbove: HTMLElement,
    spaceBelow: HTMLElement,
  ) {
    this.scrollArea = scrollArea;
    this.scrollBarSurface = scrollBarSurface;
    this.content = content;
    this.spaceAbove = spaceAbove;
    this.spaceBelow = spaceBelow;
  }

  /** Negative when there is empty space above the note. */
  get(): number {
    return this.scrollArea.scrollTop - this.heightAbove;
  }

  set(position: number): void {
    const { clientHeight } = this.scrollArea;
    // The browser rounds the heights, so the space below is a little larger than necessary.
    const missingHeight = position + clientHeight + roundingReserve - this.content.offsetHeight;
    // Whole pixels of the screen keep the background picture sharp.
    const heightAbove = Math.ceil(Math.max(-position, 0) * devicePixelRatio) / devicePixelRatio;
    this.setSpaces(heightAbove, position > 0 ? Math.max(missingHeight, 0) : 0);
    this.scrollArea.scrollTop = position + this.heightAbove;
    this.moveScrollBarSurface();
  }

  /** Must follow every scroll, because the background there is not a part of the scrolled text. */
  moveScrollBarSurface(): void {
    this.scrollBarSurface.style.backgroundPositionY = `${-this.get()}px`;
  }

  /** Removes empty space that is outside the window. Nothing moves on the screen. */
  removeHiddenSpace(): void {
    if (this.heightAbove > 0 || this.heightBelow > 0) {
      this.set(this.get());
    }
  }

  private setSpaces(heightAbove: number, heightBelow: number): void {
    if (heightAbove !== this.heightAbove) {
      this.heightAbove = heightAbove;
      this.spaceAbove.style.height = `${heightAbove}px`;
      // The background picture begins together with the note.
      this.scrollArea.style.backgroundPositionY = `${heightAbove}px`;
    }

    if (heightBelow !== this.heightBelow) {
      this.heightBelow = heightBelow;
      this.spaceBelow.style.height = `${heightBelow}px`;
    }
  }
}
