import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import type { OpenNote } from '../note-editor/open-note';
import { addDialogStubs, addLayoutStubs } from '../testing/layout-stubs';
import { LibraryFixture, settle } from '../testing/library-fixture';
import { ConflictDialog } from './conflict-dialog';
import { LibraryRefresher } from './library-refresher';

describe('ConflictDialog', () => {
  let library: LibraryFixture;
  let element: HTMLElement;
  let firstNote: OpenNote;

  function getButtons(): HTMLButtonElement[] {
    return [...element.querySelectorAll('button')];
  }

  async function createConflict(note: OpenNote): Promise<void> {
    library.type(note, 'mine');
    library.changeFile(note.reference.noteId, 'same\noutside\n');
    await TestBed.inject(LibraryRefresher).refresh();
    await settle();
  }

  beforeEach(async () => {
    vi.useFakeTimers();
    addLayoutStubs();
    addDialogStubs();
    library = new LibraryFixture();
    const fixture = TestBed.createComponent(ConflictDialog);
    TestBed.inject(ApplicationRef).attachView(fixture.componentRef.hostView);
    element = fixture.nativeElement as HTMLElement;
    document.body.append(element);
    firstNote = library.open('a');
    await createConflict(firstNote);
  });

  afterEach(() => {
    vi.useRealTimers();
    element.remove();
  });

  it('shows both versions with their differences', () => {
    const versions = [...element.querySelectorAll('section')].map((section) => section.innerHTML);

    expect(element.querySelector('dialog')?.open).toBe(true);
    expect(versions).toHaveLength(2);
    expect(element.querySelectorAll('.different')).toHaveLength(3);
  });

  it('never gives the focus to a button by itself', () => {
    expect(document.activeElement).toBe(element.querySelector('dialog'));
  });

  it('accepts a choice only after the user could have noticed the question', async () => {
    const secondNote = library.open('b');
    await createConflict(secondNote);
    expect(getButtons().every((button) => button.disabled)).toBe(true);

    await vi.advanceTimersByTimeAsync(600);
    await settle();
    getButtons()[0]?.click();
    await settle();
    expect(library.open('a').text()).toBe('same\noutside\n');

    // The second click of a double click must not decide about the next note.
    getButtons()[0]?.click();
    await settle();
    expect(secondNote.text()).toBe('mine\n');
    expect(element.querySelector('h2')?.textContent).toContain('“b”');

    await vi.advanceTimersByTimeAsync(600);
    await settle();
    getButtons()[1]?.click();
    await settle();
    expect(library.readFile('b')).toBe('mine\n');
    expect(element.querySelector('dialog')?.open).toBe(false);
  });

  it('does not ask again when the files are only read again', async () => {
    await vi.advanceTimersByTimeAsync(600);
    await TestBed.inject(LibraryRefresher).refresh();
    await settle();

    expect(getButtons().every((button) => !button.disabled)).toBe(true);
  });
});
