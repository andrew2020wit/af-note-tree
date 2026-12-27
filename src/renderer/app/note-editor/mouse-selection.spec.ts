import type { NoteEditor } from '../../../core';
import { createEditor, describeState } from '../../../core/testing/editor-notation';
import { MouseSelection } from './mouse-selection';

const lineHeight = 20;

/** Every node is one line, and every character is one pixel wide. */
describe('MouseSelection', () => {
  let noteEditor: NoteEditor;
  let mouseSelection: MouseSelection;
  let scrollArea: HTMLElement;

  function open(...lines: string[]): void {
    noteEditor = createEditor(...lines);
    mouseSelection = new MouseSelection({
      getState: () => noteEditor.state,
      getScrollArea: () => scrollArea,
      findPlace: (x, y) => {
        const { nodes } = noteEditor.state;
        const index = Math.floor((y + scrollArea.scrollTop) / lineHeight);
        const nodeIndex = Math.min(Math.max(index, 0), nodes.length - 1);

        return {
          nodeIndex,
          offset: Math.min(x, nodes[nodeIndex]?.text.length ?? 0),
          isAtLineEnd: false,
        };
      },
      getNodeTop: (nodeIndex) => nodeIndex * lineHeight - scrollArea.scrollTop,
      run: (command) => noteEditor.execute(command),
    });
  }

  function press(nodeIndex: number, x: number, options: MouseEventInit = {}): void {
    mouseSelection.start(createEvent(nodeIndex, x, { detail: 1, ...options }));
  }

  function moveTo(nodeIndex: number, x: number): void {
    mouseSelection.move(createEvent(nodeIndex, x, { buttons: 1 }));
  }

  function createEvent(nodeIndex: number, x: number, options: MouseEventInit): MouseEvent {
    return new MouseEvent('mousemove', {
      clientX: x,
      clientY: nodeIndex * lineHeight + lineHeight / 2,
      ...options,
    });
  }

  beforeEach(() => {
    vi.useFakeTimers();
    scrollArea = document.createElement('div');
    scrollArea.getBoundingClientRect = () => ({ top: 0, bottom: 200 }) as DOMRect;
  });

  afterEach(() => {
    mouseSelection.finish();
    vi.useRealTimers();
  });

  it('puts the cursor where the button is pressed', () => {
    open('One|', 'Two');
    press(1, 2);

    expect(describeState(noteEditor.state)).toEqual(['One', 'Tw|o']);
  });

  it('selects text in the node, whole nodes outside it, and text again', () => {
    open('One|', 'Two', 'Three');
    press(1, 1);
    moveTo(1, 3);
    expect(describeState(noteEditor.state)).toEqual(['One', 'T|wo|', 'Three']);

    moveTo(2, 0);
    expect(describeState(noteEditor.state)).toEqual(['One', '>Two', '>Three']);

    moveTo(1, 0);
    expect(describeState(noteEditor.state)).toEqual(['One', '|T|wo', 'Three']);
  });

  it('stops when the button was released outside the window', () => {
    open('One|', 'Two');
    press(0, 0);
    mouseSelection.move(createEvent(1, 0, { buttons: 0 }));

    expect(mouseSelection.isActive).toBe(false);
    expect(describeState(noteEditor.state)).toEqual(['|One', 'Two']);
  });

  it('selects by words after a double click, and the whole text after a triple one', () => {
    open('one two three|');
    press(0, 5, { detail: 2 });
    expect(describeState(noteEditor.state)).toEqual(['one |two| three']);

    moveTo(0, 9);
    expect(describeState(noteEditor.state)).toEqual(['one |two three|']);

    moveTo(0, 1);
    expect(describeState(noteEditor.state)).toEqual(['|one two| three']);

    press(0, 5, { detail: 3 });
    expect(describeState(noteEditor.state)).toEqual(['|one two three|']);
  });

  it('extends the selection with Shift', () => {
    open('One', 'Two|', 'Three');
    press(1, 1, { shiftKey: true });
    expect(describeState(noteEditor.state)).toEqual(['One', 'T|wo|', 'Three']);

    press(0, 1, { shiftKey: true });
    expect(describeState(noteEditor.state)).toEqual(['>One', '>Two', 'Three']);
  });

  it('does not select nodes when an empty node above disappears', () => {
    open('One', '|', 'Two', 'Three');
    press(2, 1);
    expect(describeState(noteEditor.state)).toEqual(['One', 'T|wo', 'Three']);

    moveTo(2, 2);
    expect(describeState(noteEditor.state)).toEqual(['One', 'T|w|o', 'Three']);
  });

  it('scrolls while the pointer is outside the text', () => {
    open(...Array.from({ length: 50 }, (_, i) => (i === 0 ? '|0' : `${i}`)));
    press(0, 0);
    moveTo(12, 0);
    vi.advanceTimersByTime(500);
    expect(scrollArea.scrollTop).toBeGreaterThan(100);

    mouseSelection.finish();
    const { scrollTop } = scrollArea;
    vi.advanceTimersByTime(500);
    expect(scrollArea.scrollTop).toBe(scrollTop);
  });
});
