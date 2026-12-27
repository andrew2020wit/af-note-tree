import { TestBed } from '@angular/core/testing';

import { App } from './app';
import { APPLICATION_BRIDGE } from './application-bridge.token';
import { available } from './testing/library-fixture';
import { addDialogStubs, addLayoutStubs } from './testing/layout-stubs';
import { createNotes, FakeApplicationBridge } from './testing/fake-application-bridge';

async function renderApp(fakeBridge: FakeApplicationBridge): Promise<HTMLElement> {
  addLayoutStubs();
  addDialogStubs();
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_BRIDGE, useValue: fakeBridge.bridge }],
  });

  const fixture = TestBed.createComponent(App);
  await vi.waitFor(async () => {
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('Opening');
  });
  await fixture.whenStable();

  return fixture.nativeElement as HTMLElement;
}

function press(key: string, options: KeyboardEventInit = {}): void {
  const target = document.activeElement ?? document.body;
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...options }));
}

describe('App', () => {
  it('offers to choose a folder on the first start', async () => {
    const element = await renderApp(new FakeApplicationBridge());

    expect(element.querySelector('h1')?.textContent).toBe('Welcome to AF Note Tree');
  });

  it('shows the tree and the last opened note', async () => {
    const fakeBridge = new FakeApplicationBridge();
    fakeBridge.settings = { ...fakeBridge.settings, libraryPath: 'C:\\Library' };
    fakeBridge.localState = {
      ...fakeBridge.localState,
      lastOpenedNote: { bookId: 'work', noteId: 'b' },
    };
    fakeBridge.library = {
      folderPath: 'C:\\Library',
      books: [{ status: 'available', id: 'work', name: 'Work', notes: createNotes('a', '\tb') }],
      noteContents: {
        work: { a: { status: 'missing' }, b: { status: 'available', text: 'Parent\n\tChild\n' } },
      },
    };
    const element = await renderApp(fakeBridge);
    const rows = [...element.querySelectorAll('[role="treeitem"]')];

    expect(rows.map((row) => row.getAttribute('aria-level'))).toEqual(['1', '2', '3']);
    expect(rows[1]?.textContent).toContain('missing');
    expect(rows[2]?.getAttribute('aria-selected')).toBe('true');
    expect(element.querySelector('h1')?.textContent).toBe('b');
    expect([...element.querySelectorAll('.node')].map((node) => node.textContent)).toEqual([
      'Parent',
      'Child',
    ]);
  });

  it('searches with the keyboard', async () => {
    const fakeBridge = new FakeApplicationBridge();
    fakeBridge.settings = { ...fakeBridge.settings, libraryPath: 'C:\\Library' };
    fakeBridge.library = {
      folderPath: 'C:\\Library',
      books: [{ status: 'available', id: 'work', name: 'Work', notes: createNotes('a', '\tb') }],
      noteContents: { work: { a: available('One\n'), b: available('Parent\n\tone more\n') } },
    };
    const element = await renderApp(fakeBridge);
    // The key of the letter F on the Ukrainian layout.
    press('а', { code: 'KeyF', ctrlKey: true });
    TestBed.tick();
    const queryInput = element.querySelector<HTMLInputElement>('[role="combobox"]')!;
    queryInput.value = 'one';
    queryInput.dispatchEvent(new Event('input'));
    TestBed.tick();

    expect([...element.querySelectorAll('.heading')].map((heading) => heading.textContent)).toEqual(
      ['aWork', 'bWork › a'],
    );
    expect([...element.querySelectorAll('mark')].map((mark) => mark.textContent)).toEqual([
      'One',
      'one',
    ]);
    expect(element.querySelector('.parents')?.textContent).toBe('Parent');
    expect(element.querySelector('[role="status"]')?.textContent).toBe('2 results');

    for (const key of ['ArrowDown', 'Enter']) {
      queryInput.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      TestBed.tick();
    }

    expect(element.querySelector('[role="combobox"]')).toBeNull();
    expect(element.querySelector('h1')?.textContent).toBe('b');
    expect(element.querySelector('[contenteditable]')?.textContent).toBe('one more');
  });

  it('switches focus mode with a key', async () => {
    const fakeBridge = new FakeApplicationBridge();
    fakeBridge.settings = { ...fakeBridge.settings, libraryPath: 'C:\\Library' };
    const element = await renderApp(fakeBridge);
    press('F8');
    TestBed.tick();

    expect(fakeBridge.settings.isFocusModeEnabled).toBe(true);
    expect(element.querySelector('[aria-label="Focus mode"]')?.getAttribute('aria-pressed')).toBe(
      'true',
    );
  });

  it('opens the settings in place of the tree and closes them for a new note', async () => {
    const fakeBridge = new FakeApplicationBridge();
    fakeBridge.settings = { ...fakeBridge.settings, libraryPath: 'C:\\Library' };
    fakeBridge.library = {
      folderPath: 'C:\\Library',
      books: [{ status: 'available', id: 'work', name: 'Work', notes: createNotes('a') }],
      noteContents: { work: { a: available('Text\n') } },
    };
    const element = await renderApp(fakeBridge);
    const isTreeShown = (): boolean => !element.querySelector('nav')?.hidden;
    const comma = { code: 'Comma', ctrlKey: true };
    // After the start the focus goes to the tree. It would interrupt the naming of the new note.
    await vi.waitFor(() => expect(document.activeElement?.className).toBe('tree'));

    // The key of the comma on the Ukrainian layout, twice.
    for (const isTreeExpected of [false, true, false]) {
      press('б', comma);
      TestBed.tick();
      expect(isTreeShown()).toBe(isTreeExpected);
      expect(element.querySelector('app-settings-panel') === null).toBe(isTreeExpected);
    }

    press('n', { ctrlKey: true });
    await vi.waitFor(() => {
      TestBed.tick();
      expect(element.querySelector('.name-input')).not.toBeNull();
    });
    expect(isTreeShown()).toBe(true);
    expect(element.querySelector('app-settings-panel')).toBeNull();
  });

  it('lets the user type in the restored note at once', async () => {
    // jsdom does not know that such an element can have the focus.
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    const fakeBridge = new FakeApplicationBridge();
    fakeBridge.settings = { ...fakeBridge.settings, libraryPath: 'C:\\Library' };
    fakeBridge.localState = {
      ...fakeBridge.localState,
      lastOpenedNote: { bookId: 'work', noteId: 'a' },
    };
    fakeBridge.library = {
      folderPath: 'C:\\Library',
      books: [{ status: 'available', id: 'work', name: 'Work', notes: createNotes('a') }],
      noteContents: { work: { a: { status: 'available', text: 'Text\n' } } },
    };
    const element = await renderApp(fakeBridge);

    await vi.waitFor(() =>
      expect(focus.mock.contexts).toContain(element.querySelector('[contenteditable]')),
    );
  });
});
