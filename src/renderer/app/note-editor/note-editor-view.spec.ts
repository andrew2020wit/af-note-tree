import { ApplicationRef } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';

import type { TextSelection } from '../../../core';
import { describeState } from '../../../core/testing/editor-notation';
import { APPLICATION_BRIDGE } from '../application-bridge.token';
import { FakeApplicationBridge } from '../testing/fake-application-bridge';
import { SettingsState } from '../settings/settings-state';
import { addLayoutStubs } from '../testing/layout-stubs';
import { NoteLinks } from '../note-links/note-links';
import { BookWords } from '../word-completion/book-words';
import { NoteEditorView } from './note-editor-view';
import { OpenNote } from './open-note';

describe('NoteEditorView', () => {
  let fixture: ComponentFixture<NoteEditorView>;
  let note: OpenNote;
  let fakeBridge: FakeApplicationBridge;

  function getElement(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function getActiveElement(): HTMLElement {
    const activeElement = getElement().querySelector<HTMLElement>('[contenteditable]');

    if (!activeElement) {
      throw new Error('There is no active node on the page');
    }

    return activeElement;
  }

  function press(key: string, options: KeyboardEventInit = {}): KeyboardEvent {
    const event = new KeyboardEvent('keydown', {
      key,
      bubbles: true,
      cancelable: true,
      ...options,
    });
    getActiveElement().dispatchEvent(event);

    return event;
  }

  /** What the browser does when the user types at the end of the text. */
  function type(text: string, eventName = 'input'): void {
    const activeElement = getActiveElement();
    activeElement.textContent += text;
    document.getSelection()?.selectAllChildren(activeElement);
    document.getSelection()?.collapseToEnd();
    activeElement.dispatchEvent(new Event(eventName, { bubbles: true }));
  }

  function getPageLines(): string[] {
    return [...getElement().querySelectorAll('.text')].map((element) => element.textContent);
  }

  beforeEach(async () => {
    addLayoutStubs();
    // jsdom does not know that such an element can have the focus. Other test files may run in the same
    // process, so the real method must come back after every test.
    vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function (this: HTMLElement) {
      vi.spyOn(document, 'activeElement', 'get').mockReturnValue(this);
    });
    fakeBridge = new FakeApplicationBridge();
    TestBed.configureTestingModule({
      providers: [{ provide: APPLICATION_BRIDGE, useValue: fakeBridge.bridge }],
    });
    note = new OpenNote({ bookId: 'work', noteId: 'note' }, 'A\n\tB\nC', 1);
    fixture = TestBed.createComponent(NoteEditorView);
    fixture.componentRef.setInput('note', note);
    fixture.componentRef.setInput('name', 'Name');
    TestBed.inject(ApplicationRef).attachView(fixture.componentRef.hostView);
    await fixture.whenStable();
    fixture.componentInstance.focus();
  });

  afterEach(() => vi.restoreAllMocks());

  it('lets the user edit only the active node', () => {
    expect(getPageLines()).toEqual(['A', 'B', 'C']);
    expect(getElement().querySelectorAll('[contenteditable]')).toHaveLength(1);
    expect(getActiveElement().textContent).toBe('B');
    expect(getElement().querySelectorAll('.parent')).toHaveLength(1);
  });

  it('takes typed text from the page', () => {
    type('!');

    expect(describeState(note.state())).toEqual(['A', '\tB!|', 'C']);
  });

  it('draws the result of a command before the next key', () => {
    expect(press('Enter').defaultPrevented).toBe(true);
    expect(getPageLines()).toEqual(['A', 'B', '', 'C']);

    press('Tab');
    type('x');
    expect(describeState(note.state())).toEqual(['A', '\tB', '\t\tx|', 'C']);
  });

  it('adds a child with Enter and a sibling with Shift+Enter', () => {
    note.execute((state) => ({ ...state, activeNodeIndex: 0, selection: cursorAt(1) }));
    TestBed.tick();
    fixture.componentInstance.focus();
    press('Enter');
    expect(describeState(note.state())).toEqual(['A', '\t|', '\tB', 'C']);

    press('z', { ctrlKey: true });
    expect(press('Enter', { shiftKey: true }).defaultPrevented).toBe(true);
    expect(describeState(note.state())).toEqual(['A', '\tB', '|', 'C']);
  });

  it('keeps the depth and the focus on Tab inside the text', () => {
    press('Enter');
    type('x');
    expect(press('Tab').defaultPrevented).toBe(true);
    expect(describeState(note.state())).toEqual(['A', '\tB', '\tx|', 'C']);
  });

  it('inserts the text from the settings with Shift+Tab as one undo step', async () => {
    type(' C');
    expect(press('Tab', { shiftKey: true }).defaultPrevented).toBe(true);
    expect(describeState(note.state())).toEqual(['A', '\tB C => |', 'C']);
    expect(getPageLines()).toEqual(['A', 'B C => ', 'C']);
    press('z', { ctrlKey: true });
    expect(describeState(note.state())).toEqual(['A', '\tB C|', 'C']);

    await TestBed.inject(SettingsState).change({ insertedText: '' });
    expect(press('Tab', { shiftKey: true }).defaultPrevented).toBe(true);
    expect(describeState(note.state())).toEqual(['A', '\tB C|', 'C']);
  });

  it('moves the node up with Shift+Tab at the start of its text', () => {
    note.execute((state) => ({ ...state, selection: cursorAt(0) }));
    TestBed.tick();
    fixture.componentInstance.focus();
    press('Tab', { shiftKey: true });

    expect(describeState(note.state())).toEqual(['A', '|B', 'C']);
  });

  it('leaves keys inside the text to the browser', () => {
    note.execute((state) => ({ ...state, selection: cursorAt(0) }));
    TestBed.tick();
    fixture.componentInstance.focus();

    expect(press('Delete').defaultPrevented).toBe(false);
    expect(press('ArrowRight').defaultPrevented).toBe(false);
    expect(press('Backspace').defaultPrevented).toBe(true);
    expect(describeState(note.state())).toEqual(['A|B', 'C']);
  });

  it('undoes and redoes with keys', () => {
    type('!');
    press('z', { ctrlKey: true });
    expect(getPageLines()).toEqual(['A', 'B', 'C']);

    press('z', { ctrlKey: true, shiftKey: true });
    expect(getPageLines()).toEqual(['A', 'B!', 'C']);
  });

  it('switches bold text with Ctrl+B on any keyboard layout', () => {
    note.execute((state) => ({ ...state, selection: { ...cursorAt(0), focusOffset: 1 } }));
    TestBed.tick();
    fixture.componentInstance.focus();
    expect(press('и', { code: 'KeyB', ctrlKey: true }).defaultPrevented).toBe(true);
    expect(describeState(note.state())).toEqual(['A', '\t|<b>B</b>|', 'C']);
    expect(getActiveElement().querySelector('b')?.textContent).toBe('B');
    expect(note.text()).toBe('A\n\t<b>B</b>\nC\n');

    press('b', { ctrlKey: true });
    expect(getActiveElement().querySelector('b')).toBeNull();
    expect(note.text()).toBe('A\n\tB\nC\n');
  });

  it('types bold text after Ctrl+B', () => {
    press('b', { ctrlKey: true });
    type('x');
    type('y');
    expect(getActiveElement().querySelector('b')?.textContent).toBe('xy');

    press('b', { ctrlKey: true });
    type('z');
    expect(note.text()).toBe('A\n\tB<b>xy</b>z\nC\n');
  });

  describe('links', () => {
    const linkText = '<a href="k3f9x2ab">link</a>';

    async function openNote(text: string): Promise<void> {
      note = new OpenNote({ bookId: 'work', noteId: 'other' }, text, 0);
      fixture.componentRef.setInput('note', note);
      await fixture.whenStable();
      fixture.componentInstance.focus();
    }

    function pressLink(options: MouseEventInit): void {
      // In jsdom everything to the right of this place is the scroll bar.
      const clientX = -1;
      getElement()
        .querySelector('.text a')!
        .dispatchEvent(
          new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX, ...options }),
        );
    }

    function getMenuItems(): string[] {
      return [...getElement().querySelectorAll('[role="menuitem"]:enabled span')].map(
        (element) => element.textContent,
      );
    }

    function openMenu(): void {
      // The menu key. jsdom has no popovers and no places of characters.
      getActiveElement().dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }));
    }

    beforeEach(() => {
      HTMLElement.prototype.showPopover = () => undefined;
      HTMLElement.prototype.hidePopover = () => undefined;
    });

    it('open their notes with Ctrl and a click, and with Ctrl+Enter', async () => {
      const open = vi.spyOn(TestBed.inject(NoteLinks), 'open').mockReturnValue(true);
      await openNote(`A ${linkText}`);
      pressLink({});
      expect(open).not.toHaveBeenCalled();

      pressLink({ ctrlKey: true });
      expect(open).toHaveBeenCalledExactlyOnceWith({ bookId: 'work', noteId: 'k3f9x2ab' });

      expect(press('Enter', { ctrlKey: true }).defaultPrevented).toBe(true);
      expect(open).toHaveBeenCalledTimes(2);
      press('Enter', { ctrlKey: true, repeat: true });
      expect(open).toHaveBeenCalledTimes(2);
      expect(note.text()).toBe(`A ${linkText}\n`);
    });

    it('are removed with Ctrl+Shift+K, and their text stays', async () => {
      await openNote(`A ${linkText}`);
      expect(getElement().querySelector('.text a')).not.toBeNull();
      press('k', { ctrlKey: true, shiftKey: true });

      expect(getElement().querySelector('.text a')).toBeNull();
      expect(note.text()).toBe('A link\n');
    });

    it('are asked for with Ctrl+K only when text is selected', async () => {
      const startChoosing = vi.spyOn(TestBed.inject(NoteLinks), 'startChoosing');
      await openNote('Text');
      expect(press('k', { ctrlKey: true }).defaultPrevented).toBe(true);
      expect(startChoosing).not.toHaveBeenCalled();

      press('a', { ctrlKey: true });
      press('k', { ctrlKey: true });
      expect(startChoosing).toHaveBeenCalledExactlyOnceWith(note);
    });

    it('have a menu that depends on the selection', async () => {
      await openNote(`A ${linkText}`);
      openMenu();
      expect(getMenuItems()).toEqual([
        'Bold',
        'Link to a note…',
        'Open the link',
        'Remove the link',
      ]);

      await openNote('Text');
      openMenu();
      expect(getMenuItems()).toEqual(['Bold']);

      press('a', { ctrlKey: true });
      openMenu();
      expect(getMenuItems()).toEqual(['Bold', 'Link to a note…']);
      getElement().querySelector<HTMLElement>('[role="menuitem"]')!.click();
      expect(note.text()).toBe('<b>Text</b>\n');
    });

    it('lose their address when they are pasted into a book without their notes', async () => {
      await openNote('');
      const clipboardData = {
        getData: (type: string) => (type === 'text/plain' ? 'link' : linkText),
      };
      getActiveElement().dispatchEvent(
        Object.assign(new Event('paste', { bubbles: true, cancelable: true }), { clipboardData }),
      );

      expect(note.text()).toBe('link\n');
    });

    it('never run anything from the file', async () => {
      await openNote(
        '<a href="javascript:run()" onclick="run()">a</a> <a onclick="run()" href="k3f9x2ab">b</a>',
      );
      const elements = [...getElement().querySelectorAll('.text *')];

      expect(elements.map((element) => element.outerHTML)).toEqual(['<a>b</a>']);
    });
  });

  it('shows typed tags as text', () => {
    type('<img src=x onerror=alert(1)>');

    expect(getActiveElement().childElementCount).toBe(0);
    expect(getPageLines()[1]).toBe('B<img src=x onerror=alert(1)>');
    expect(note.text()).toBe('A\n\tB&lt;img src=x onerror=alert(1)>\nC\n');
  });

  it('waits for the end of the input method', () => {
    getActiveElement().dispatchEvent(new Event('compositionstart', { bubbles: true }));
    type('に');
    expect(press('Enter').defaultPrevented).toBe(false);
    expect(describeState(note.state())).toEqual(['A', '\tB|', 'C']);

    type('ほ', 'compositionend');
    expect(describeState(note.state())).toEqual(['A', '\tBにほ|', 'C']);
  });

  it('never puts unfinished text into another node', () => {
    getActiveElement().dispatchEvent(new Event('compositionstart', { bubbles: true }));
    note.execute((state) => ({ ...state, activeNodeIndex: 2, selection: cursorAt(1) }));
    TestBed.tick();
    type('に', 'compositionend');

    expect(note.text()).toBe('A\n\tB\nC\n');
  });

  it('draws a change from outside before the user types', () => {
    note.execute((state) => ({ ...state, activeNodeIndex: 2, selection: cursorAt(1) }));
    press('ArrowRight');
    type('!');

    expect(describeState(note.state())).toEqual(['A', '\tB', 'C!|']);
  });

  it('allows the browser to change only the text', () => {
    const allowedTypes = ['insertText', 'insertCompositionText', 'deleteWordBackward'];
    const forbiddenTypes = ['insertParagraph', 'insertLineBreak', 'insertFromDrop', 'formatBold'];

    for (const inputType of [...allowedTypes, ...forbiddenTypes]) {
      const event = new InputEvent('beforeinput', { inputType, bubbles: true, cancelable: true });
      getActiveElement().dispatchEvent(event);

      expect(event.defaultPrevented, inputType).toBe(forbiddenTypes.includes(inputType));
    }
  });

  it('selects whole nodes and works with all of them', () => {
    press('ArrowDown', { shiftKey: true });
    expect(getElement().querySelectorAll('.selected')).toHaveLength(2);
    expect(document.activeElement?.classList).toContain('nodes');

    press('Delete');
    expect(describeState(note.state())).toEqual(['A|']);
  });

  it('selects the text first, then the whole note', () => {
    press('a', { ctrlKey: true });
    expect(describeState(note.state())).toEqual(['A', '\t|B|', 'C']);

    press('a', { ctrlKey: true });
    expect(describeState(note.state())).toEqual(['>A', '\t>B', '>C']);

    press('Escape');
    expect(describeState(note.state())).toEqual(['A|', '\tB', 'C']);
  });

  describe('in focus mode', () => {
    function getVisibleLines(): string[] {
      return [...getElement().querySelectorAll('.node:not([hidden]) .text')].map(
        (element) => element.textContent,
      );
    }

    async function open(text: string, activeNodeIndex: number): Promise<void> {
      note = new OpenNote({ bookId: 'work', noteId: 'other' }, text, activeNodeIndex);
      fixture.componentRef.setInput('note', note);
      await fixture.whenStable();
      fixture.componentInstance.focus();
    }

    beforeEach(async () => {
      await TestBed.inject(SettingsState).change({ isFocusModeEnabled: true });
      await open('A\n\tA1\n\t\tA1a\n\tA2\nB\n\tB1\nC', 0);
    });

    it('shows only nodes around the active one', async () => {
      expect(getVisibleLines()).toEqual(['A', 'A1', 'A2', 'B', 'C']);
      expect(
        [...getElement().querySelectorAll('.collapsed')].map((element) => element.textContent),
      ).toEqual(['A1', 'B']);

      await TestBed.inject(SettingsState).toggleFocusMode();
      TestBed.tick();
      expect(getVisibleLines()).toHaveLength(7);
      expect(getElement().querySelector('.collapsed')).toBeNull();
    });

    it('moves by visible nodes', () => {
      press('Home');
      press('ArrowRight', { altKey: true });
      expect(getVisibleLines()).toEqual(['A', 'A1', 'A1a', 'A2', 'B', 'C']);

      press('ArrowDown', { altKey: true });
      press('ArrowDown');
      expect(getActiveElement().textContent).toBe('B');
      expect(getVisibleLines()).toEqual(['A', 'B', 'B1', 'C']);

      press('ArrowUp');
      expect(getActiveElement().textContent).toBe('A');
    });

    it('shows a hidden node when it becomes active', () => {
      note.execute((state) => ({ ...state, activeNodeIndex: 5, selection: cursorAt(0) }));
      TestBed.tick();

      expect(getVisibleLines()).toEqual(['A', 'B', 'B1', 'C']);
    });

    it('selects hidden nodes together with their parents', async () => {
      await open('A\nB\n\tB1', 0);
      press('ArrowDown', { shiftKey: true });
      expect(getElement().querySelectorAll('.selected')).toHaveLength(3);

      press('ArrowUp', { shiftKey: true });
      expect(getElement().querySelectorAll('.selected')).toHaveLength(1);

      press('a', { ctrlKey: true });
      press('ArrowDown');
      expect(getActiveElement().textContent).toBe('B');
    });

    it('shows everything that a command and undo bring', () => {
      press('Enter');
      type('New');
      expect(getVisibleLines()).toEqual(['A', 'New', 'A1', 'A2', 'B', 'C']);

      press('z', { ctrlKey: true });
      press('z', { ctrlKey: true });
      expect(getVisibleLines()).toEqual(['A', 'A1', 'A2', 'B', 'C']);

      press('Enter', { shiftKey: true });
      type('New');
      expect(getVisibleLines()).toEqual(['A', 'New', 'B', 'C']);

      press('z', { ctrlKey: true });
      press('z', { ctrlKey: true });
      expect(getVisibleLines()).toEqual(['A', 'A1', 'A2', 'B', 'C']);
    });
  });

  it('keeps the cursor of a note that takes the place of the focused one', async () => {
    getActiveElement().dispatchEvent(new Event('focusin', { bubbles: true }));
    note = new OpenNote({ bookId: 'work', noteId: 'other' }, 'Other', 0);
    fixture.componentRef.setInput('note', note);
    await fixture.whenStable();
    document.dispatchEvent(new Event('selectionchange'));

    expect(describeState(note.state())).toEqual(['Other|']);
  });

  describe('marker of the keyboard language', () => {
    function getMarker(): string | null {
      const marker = getElement().querySelector<HTMLElement>('.language-marker');

      return marker === null || marker.hidden ? null : marker.textContent;
    }

    function wait(milliseconds: number): void {
      vi.advanceTimersByTime(milliseconds);
      TestBed.tick();
    }

    beforeEach(() => {
      vi.useFakeTimers();
      getActiveElement().dispatchEvent(new Event('focusin', { bubbles: true }));
      fakeBridge.switchKeyboard('uk');
      TestBed.tick();
    });

    afterEach(() => vi.useRealTimers());

    it('disappears while the user types and returns after the chosen time', async () => {
      expect(getMarker()).toBe('uk');

      type('!');
      expect(getMarker()).toBeNull();
      wait(2500);
      type('!');
      wait(2900);
      expect(getMarker()).toBeNull();
      wait(200);
      expect(getMarker()).toBe('uk');

      await TestBed.inject(SettingsState).change({ languageMarkerSeconds: 10 });
      type('!');
      wait(9900);
      expect(getMarker()).toBeNull();
      wait(200);
      expect(getMarker()).toBe('uk');
    });

    it('stays until the text changes', () => {
      wait(100_000);
      expect(getMarker()).toBe('uk');

      press('Home');
      press('ArrowUp');
      expect(getMarker()).toBe('uk');

      press('Enter');
      expect(getMarker()).toBeNull();
    });

    it('does not wait longer when the cursor moves', () => {
      type('!');
      wait(2000);
      press('Home');
      wait(900);
      expect(getMarker()).toBeNull();
      wait(200);
      expect(getMarker()).toBe('uk');
    });

    it('shows another language at once', () => {
      type('!');
      fakeBridge.switchKeyboard('en');
      TestBed.tick();
      expect(getMarker()).toBe('en');

      type('?');
      expect(getMarker()).toBeNull();
    });

    it('does not take another layout of the same language for a switch', () => {
      type('!');
      fakeBridge.switchKeyboard('uk');
      TestBed.tick();
      expect(getMarker()).toBeNull();
    });

    it('is hidden during unfinished text of an input method', () => {
      getActiveElement().dispatchEvent(new Event('compositionstart', { bubbles: true }));
      type('に');
      TestBed.tick();
      expect(getMarker()).toBeNull();

      type('ほ', 'compositionend');
      expect(getMarker()).toBeNull();
      wait(3100);
      expect(getMarker()).toBe('uk');
    });

    it('is hidden with a selection', () => {
      press('a', { ctrlKey: true });
      expect(getMarker()).toBeNull();

      press('a', { ctrlKey: true });
      expect(getMarker()).toBeNull();
    });

    it('is hidden without the focus and when the layout is not known', async () => {
      vi.spyOn(document, 'hasFocus').mockReturnValue(false);
      getActiveElement().dispatchEvent(new Event('focusout', { bubbles: true }));
      await Promise.resolve();
      TestBed.tick();
      expect(getMarker()).toBeNull();

      getActiveElement().dispatchEvent(new Event('focusin', { bubbles: true }));
      TestBed.tick();
      expect(getMarker()).toBe('uk');

      fakeBridge.switchKeyboard(null);
      TestBed.tick();
      expect(getMarker()).toBeNull();
    });

    it('does not take another note for typing', () => {
      const showOtherNote = (noteId: string): void => {
        fixture.componentRef.setInput('note', new OpenNote({ bookId: 'work', noteId }, 'Other', 0));
        TestBed.tick();
      };
      showOtherNote('second');
      expect(getMarker()).toBe('uk');

      type('!');
      showOtherNote('third');
      expect(getMarker()).toBeNull();
      wait(3100);
      expect(getMarker()).toBe('uk');
    });

    it('can be switched off', async () => {
      await TestBed.inject(SettingsState).change({ isLanguageMarkerEnabled: false });
      TestBed.tick();
      expect(getMarker()).toBeNull();
    });
  });

  describe('completion of words', () => {
    function getCompletion(): string | null {
      const completion = getElement().querySelector<HTMLElement>('.completion');

      return completion === null || completion.hidden ? null : completion.textContent;
    }

    beforeEach(() => {
      vi.spyOn(TestBed.inject(BookWords), 'findCompletion').mockImplementation(
        (_note, typedWord) =>
          'настройк'.startsWith(typedWord) && typedWord.length >= 3
            ? 'настройк'.slice(typedWord.length) || null
            : null,
      );
      getActiveElement().dispatchEvent(new Event('focusin', { bubbles: true }));
      type(' нас');
    });

    it('is accepted with Tab as one undo step', () => {
      expect(getCompletion()).toBe('тройк');
      expect(press('Tab').defaultPrevented).toBe(true);
      expect(describeState(note.state())).toEqual(['A', '\tB настройк|', 'C']);
      expect(getPageLines()).toEqual(['A', 'B настройк', 'C']);
      expect(getCompletion()).toBeNull();

      press('z', { ctrlKey: true });
      expect(describeState(note.state())).toEqual(['A', '\tB нас|', 'C']);
      expect(getCompletion()).toBeNull();
    });

    it('follows the typed letters', () => {
      type('т');
      expect(getCompletion()).toBe('ройк');
      type('а');
      expect(getCompletion()).toBeNull();
    });

    it('is not accepted with Shift+Tab', () => {
      press('Tab', { shiftKey: true });
      expect(describeState(note.state())).toEqual(['A', '\tB нас => |', 'C']);
      expect(getCompletion()).toBeNull();
    });

    it('disappears when the cursor moves, and does not come back with it', () => {
      press('Home');
      expect(getCompletion()).toBeNull();
      press('End');
      expect(getCompletion()).toBeNull();
      press('Tab');
      expect(note.text()).toBe('A\n\tB нас\nC\n');
    });

    it('does not appear after deleting letters', () => {
      type('т');
      const activeElement = getActiveElement();
      activeElement.textContent = 'B нас';
      type('');
      expect(describeState(note.state())).toEqual(['A', '\tB нас|', 'C']);
      expect(getCompletion()).toBeNull();
    });

    it('is hidden with Escape until the end of the word', () => {
      expect(press('Escape').defaultPrevented).toBe(true);
      expect(getCompletion()).toBeNull();
      type('т');
      expect(getCompletion()).toBeNull();

      type(' нас');
      expect(getCompletion()).toBe('тройк');
    });

    it('is not shown inside the text', () => {
      const activeElement = getActiveElement();
      activeElement.textContent = 'настр B';
      document.getSelection()?.collapse(activeElement.firstChild, 5);
      activeElement.dispatchEvent(new Event('input', { bubbles: true }));
      expect(getCompletion()).toBeNull();
    });

    it('waits for the end of the input method', () => {
      getActiveElement().dispatchEvent(new Event('compositionstart', { bubbles: true }));
      TestBed.tick();
      expect(getCompletion()).toBeNull();
      type('т');
      expect(getCompletion()).toBeNull();
      type('р', 'compositionend');
      expect(getCompletion()).toBe('ойк');
    });

    it('is hidden without the focus', async () => {
      vi.spyOn(document, 'hasFocus').mockReturnValue(false);
      getActiveElement().dispatchEvent(new Event('focusout', { bubbles: true }));
      await Promise.resolve();
      TestBed.tick();
      expect(getCompletion()).toBeNull();
    });

    it('takes the place of the language marker', () => {
      fakeBridge.switchKeyboard('uk');
      TestBed.tick();
      const marker = getElement().querySelector<HTMLElement>('.language-marker')!;
      expect(marker.hidden).toBe(true);

      press('Escape');
      expect(marker.hidden).toBe(false);
    });

    it('is not accepted when there is no space to show it', () => {
      press('Home');
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
        new DOMRect(0, 0, 100, 20),
      );
      press('End');
      type('т');
      expect(getElement().querySelector<HTMLElement>('.completion')!.style.visibility).toBe(
        'hidden',
      );
      press('Tab');
      expect(note.text()).toBe('A\n\tB наст\nC\n');
    });
  });

  it('shows another note', async () => {
    fixture.componentRef.setInput(
      'note',
      new OpenNote({ bookId: 'work', noteId: 'other' }, 'Other', 0),
    );
    await fixture.whenStable();

    expect(getPageLines()).toEqual(['Other']);
  });
});

function cursorAt(offset: number): TextSelection {
  return { kind: 'text', anchorOffset: offset, focusOffset: offset };
}
