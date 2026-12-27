import { TestBed } from '@angular/core/testing';

import type { GitProblem } from '../../../shared/library';
import { Notices } from '../notices/notices';
import type { OpenNote } from '../note-editor/open-note';
import { LibraryFixture, settle } from '../testing/library-fixture';
import { Autosave } from './autosave';
import { ConflictResolver } from './conflict-resolver';
import { FullSave } from './full-save';
import { NoteConflicts } from './note-conflicts';
import { UnsavedChanges } from './unsaved-changes';

describe('FullSave', () => {
  let library: LibraryFixture;
  let fullSave: FullSave;
  let note: OpenNote;

  function getMarkedKeys(): string[] {
    return [...TestBed.inject(UnsavedChanges).keys()];
  }

  function getNoticeTexts(): string[] {
    return TestBed.inject(Notices)
      .notices()
      .map((notice) => notice.text);
  }

  beforeEach(async () => {
    vi.useFakeTimers();
    library = new LibraryFixture();
    TestBed.inject(Autosave);
    TestBed.inject(UnsavedChanges);
    fullSave = TestBed.inject(FullSave);
    note = library.open('a');
    await settle();
  });

  afterEach(() => vi.useRealTimers());

  it('writes changes in memory and then commits', async () => {
    library.type(note, 'mine');
    await fullSave.save();
    await settle();

    expect(library.fakeBridge.committedContents?.['work']?.['a']).toEqual({
      status: 'available',
      text: 'mine\n',
    });
    expect(getMarkedKeys()).toEqual([]);
    expect(getNoticeTexts()).toEqual([]);
  });

  it('marks notes from the first change until the commit', async () => {
    expect(TestBed.inject(UnsavedChanges).hasChanges()).toBe(false);
    library.type(note, 'mine');
    expect(getMarkedKeys()).toEqual(['work/a']);

    await vi.advanceTimersByTimeAsync(2000);
    await settle();
    expect(note.isChanged()).toBe(false);
    expect(getMarkedKeys()).toEqual(['work/a']);

    await fullSave.save();
    await settle();
    expect(getMarkedKeys()).toEqual([]);
  });

  it('removes the mark when the user returns to the saved text', async () => {
    library.type(note, 'mine');
    await vi.advanceTimersByTimeAsync(2000);
    note.undo();
    await vi.advanceTimersByTimeAsync(2000);
    await settle();

    expect(library.readFile('a')).toBe('a\n');
    expect(getMarkedKeys()).toEqual([]);
  });

  it('does not lose the mark of a note written while git is working', async () => {
    let answer: () => void = () => undefined;
    const findUnsavedChanges = library.fakeBridge.bridge.findUnsavedChanges.bind(
      library.fakeBridge.bridge,
    );
    vi.spyOn(library.fakeBridge.bridge, 'findUnsavedChanges').mockImplementationOnce(async () => {
      const result = await findUnsavedChanges();
      await new Promise<void>((resolve) => (answer = resolve));

      return result;
    });
    void TestBed.inject(UnsavedChanges).refresh();
    await settle();
    library.type(note, 'mine');
    await vi.advanceTimersByTimeAsync(2000);
    answer();
    await settle();

    expect(getMarkedKeys()).toEqual(['work/a']);
  });

  it.each<[GitProblem, string]>([
    ['gitMissing', 'Install git'],
    ['identityMissing', 'git config --global user.name'],
    ['detachedHead', 'not on a branch'],
    ['unresolvedConflicts', 'unresolved conflicts'],
    ['gitError', 'index.lock'],
  ])('explains the problem %s and keeps the marks', async (problem, expectedText) => {
    library.fakeBridge.saveResult = { status: 'failed', problem, details: 'index.lock exists' };
    library.type(note, 'mine');
    await fullSave.save();
    await settle();

    expect(library.readFile('a')).toBe('mine\n');
    expect(getMarkedKeys()).toEqual(['work/a']);
    expect(getNoticeTexts()).toHaveLength(1);
    expect(getNoticeTexts()[0]).toContain(expectedText);

    library.fakeBridge.saveResult = { status: 'committed' };
    await fullSave.save();
    expect(getNoticeTexts()).toEqual([]);
  });

  it('does not commit when a note could not be written', async () => {
    const saveLibrary = vi.spyOn(library.fakeBridge.bridge, 'saveLibrary');
    library.makeWritesFail('Failure');
    library.type(note, 'mine');
    await fullSave.save();
    await settle();

    expect(saveLibrary).not.toHaveBeenCalled();
    expect(getMarkedKeys()).toEqual(['work/a']);
    expect(getNoticeTexts()).toHaveLength(2);
  });

  it('waits for the decision about a conflict', async () => {
    const saveLibrary = vi.spyOn(library.fakeBridge.bridge, 'saveLibrary');
    library.type(note, 'mine');
    library.changeFile('a', 'outside\n');
    const save = fullSave.save();
    await settle();
    expect(saveLibrary).not.toHaveBeenCalled();

    const [conflict] = TestBed.inject(NoteConflicts).conflicts();
    await TestBed.inject(ConflictResolver).keepMemoryVersion(conflict!);
    await settle();
    await save;
    expect(library.fakeBridge.committedContents?.['work']?.['a']).toEqual({
      status: 'available',
      text: 'mine\n',
    });
  });

  it('saves once more when it is asked during saving', async () => {
    const saveLibrary = vi.spyOn(library.fakeBridge.bridge, 'saveLibrary');
    const save = fullSave.save();
    void fullSave.save();
    void fullSave.save();
    await save;

    expect(saveLibrary).toHaveBeenCalledTimes(2);
  });
});
