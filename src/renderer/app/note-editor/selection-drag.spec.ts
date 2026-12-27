import { type NoteEditor, selectNodes } from '../../../core';
import { createEditor, describeState } from '../../../core/testing/editor-notation';
import { type DropPlace, SelectionDrag } from './selection-drag';

const lineHeight = 20;
const areaHeight = 200;
const indent = 10;

/** Every node is one line, and every character is one pixel wide. */
describe('SelectionDrag', () => {
  let noteEditor: NoteEditor;
  let selectionDrag: SelectionDrag;
  let scrollArea: HTMLElement;
  let shownPlace: DropPlace | null;
  let isOnSelection: boolean;
  let clickCount: number;

  function open(...lines: string[]): void {
    noteEditor = createEditor(...lines);
    const findIndex = (y: number): number =>
      Math.min(
        Math.max(Math.floor((y + scrollArea.scrollTop) / lineHeight), 0),
        noteEditor.state.nodes.length - 1,
      );
    selectionDrag = new SelectionDrag({
      getState: () => noteEditor.state,
      getScrollArea: () => scrollArea,
      isOnSelection: () => isOnSelection,
      findPlace: (x, y) => ({
        nodeIndex: findIndex(y),
        offset: Math.min(x, noteEditor.state.nodes[findIndex(y)]?.text.length ?? 0),
        isAtLineEnd: false,
      }),
      findNodeIndexBelow: (y) => Math.round((y + scrollArea.scrollTop) / lineHeight),
      getIndent: () => indent,
      isFocusModeOn: () => false,
      showDropPlace: (dropPlace) => (shownPlace = dropPlace),
      run: (command) => noteEditor.execute(command),
      click: () => clickCount++,
    });
  }

  function createEvent(x: number, y: number, options: MouseEventInit = {}): MouseEvent {
    return new MouseEvent('mousemove', { clientX: x, clientY: y, buttons: 1, ...options });
  }

  function press(x: number, y: number, options: MouseEventInit = {}): boolean {
    return selectionDrag.start(createEvent(x, y, { detail: 1, ...options }));
  }

  function release(x: number, y: number): void {
    selectionDrag.finish(createEvent(x, y, { buttons: 0 }));
  }

  function pressKey(key: string): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    document.body.dispatchEvent(event);

    return event;
  }

  beforeEach(() => {
    vi.useFakeTimers();
    scrollArea = document.createElement('div');
    scrollArea.getBoundingClientRect = () =>
      ({ left: 0, right: 500, top: 0, bottom: areaHeight }) as DOMRect;
    shownPlace = null;
    isOnSelection = true;
    clickCount = 0;
  });

  afterEach(() => {
    selectionDrag.cancel();
    vi.useRealTimers();
  });

  it('moves text to the place that it has shown', () => {
    open('one |two |three', 'four');
    expect(press(5, 10)).toBe(true);
    selectionDrag.move(createEvent(0, 30));
    expect(shownPlace).toMatchObject({ kind: 'text', place: { nodeIndex: 1, offset: 0 } });
    expect(selectionDrag.isActive).toBe(true);

    release(0, 30);
    expect(describeState(noteEditor.state)).toEqual(['one three', '|two |four']);
    expect(shownPlace).toBeNull();
    expect(selectionDrag.isActive).toBe(false);
  });

  it('is a click when the pointer hardly moves', () => {
    open('|one|', 'two');
    press(1, 10);
    selectionDrag.move(createEvent(3, 12));
    expect(selectionDrag.isActive).toBe(false);

    release(3, 12);
    expect(clickCount).toBe(1);
    expect(noteEditor.canUndo).toBe(false);
  });

  it('leaves other presses to the selection', () => {
    open('|one|', 'two');
    expect(press(1, 10, { detail: 2 })).toBe(false);
    expect(press(1, 10, { shiftKey: true })).toBe(false);
    isOnSelection = false;
    expect(press(1, 10)).toBe(false);

    release(1, 10);
    expect(clickCount).toBe(0);
  });

  it('takes the level of nodes from the horizontal movement', () => {
    open('A|', 'B', 'C');
    noteEditor.execute((state) => selectNodes(state, 0));
    press(100, 10);
    selectionDrag.move(createEvent(100, 42));
    expect(shownPlace).toEqual({ kind: 'nodes', place: { nodeIndex: 2, depth: 0 } });

    release(100 + indent, 42);
    expect(describeState(noteEditor.state)).toEqual(['B', '\t>A', 'C']);
  });

  it('has no place in the selection itself and outside the note', () => {
    open('A|', '\tA1', 'B');
    noteEditor.execute((state) => selectNodes(state, 0));
    press(50, 10);

    for (const [x, y] of [
      [50, 30],
      [-20, 50],
      [600, 50],
      [50, areaHeight + 30],
    ] as const) {
      selectionDrag.move(createEvent(50, 50));
      vi.advanceTimersByTime(20);
      expect(shownPlace).not.toBeNull();
      selectionDrag.move(createEvent(x, y));
      vi.advanceTimersByTime(20);
      expect(shownPlace, `${x}, ${y}`).toBeNull();
    }

    release(600, 50);
    expect(noteEditor.canUndo).toBe(false);
  });

  it('is cancelled by Escape, and other keys do nothing', () => {
    open('|one|', 'two');
    press(1, 10);
    selectionDrag.move(createEvent(0, 30));
    expect(pressKey('Delete').defaultPrevented).toBe(true);
    expect(selectionDrag.isActive).toBe(true);

    pressKey('Escape');
    expect(selectionDrag.isActive).toBe(false);
    expect(shownPlace).toBeNull();
    expect(pressKey('Delete').defaultPrevented).toBe(false);

    release(0, 30);
    expect(describeState(noteEditor.state)).toEqual(['|one|', 'two']);
    expect(clickCount).toBe(0);
  });

  it('is cancelled when the window or the button is lost, or the note changes', () => {
    open('|one|', 'two');
    const startDrag = (): void => {
      press(1, 10);
      selectionDrag.move(createEvent(0, 30));
      expect(selectionDrag.isActive).toBe(true);
    };

    startDrag();
    window.dispatchEvent(new Event('blur'));
    expect(selectionDrag.isActive).toBe(false);

    startDrag();
    selectionDrag.move(createEvent(0, 30, { buttons: 0 }));
    expect(selectionDrag.isActive).toBe(false);

    startDrag();
    noteEditor.execute((state) => selectNodes(state, 1));
    release(0, 30);
    expect(describeState(noteEditor.state)).toEqual(['>one', '>two']);
  });

  it('scrolls at the edge', () => {
    open('|0|', ...Array.from({ length: 50 }, (_, i) => `${i + 1}`));
    press(0, 10);
    selectionDrag.move(createEvent(0, areaHeight - 2));
    vi.advanceTimersByTime(500);
    expect(scrollArea.scrollTop).toBeGreaterThan(50);

    selectionDrag.cancel();
    const { scrollTop } = scrollArea;
    vi.advanceTimersByTime(500);
    expect(scrollArea.scrollTop).toBe(scrollTop);
  });
});
