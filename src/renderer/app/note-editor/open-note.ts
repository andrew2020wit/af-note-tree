import { computed, type Signal, signal, type WritableSignal } from '@angular/core';

import {
  createEditorState,
  type EditorCommand,
  type EditorState,
  findRememberedNodeIndex,
  NoteEditor,
  parseNodes,
  serializeNote,
} from '../../../core';
import { getTreeItemKey, type NoteReference } from '../../../shared/settings';

/** The text of a note in memory with its undo history. Every change goes through here. */
export class OpenNote {
  readonly reference: NoteReference;
  /** See `getTreeItemKey`. */
  readonly key: string;

  private readonly noteEditor: NoteEditor;
  private readonly diskTextSignal: WritableSignal<string | null>;
  private readonly stateSignal: WritableSignal<EditorState>;

  readonly state: Signal<EditorState>;

  /**
   * Text of the file when it was last read or written. The changes in memory are based on it.
   * `null` when the file is known to be missing.
   */
  readonly diskText: Signal<string | null>;

  /** Text of the file in the form in which this application writes it. */
  private readonly unchangedText = computed(() => {
    const diskText = this.diskTextSignal();

    return diskText === null ? null : normalizeNoteText(diskText);
  });

  /** Text for the note file. */
  readonly text = computed(() => serializeNote(this.stateSignal().nodes));

  /**
   * Whether the text in memory has to be written. A file that only looks different, for
   * example because of its line endings, does not count as a change.
   */
  readonly isChanged = computed(() => {
    const text = this.text();

    return text !== this.diskTextSignal() && text !== this.unchangedText();
  });

  readonly canUndo = computed(() => {
    this.stateSignal();

    return this.noteEditor.canUndo;
  });

  readonly canRedo = computed(() => {
    this.stateSignal();

    return this.noteEditor.canRedo;
  });

  readonly rememberedNodeIndex = computed(() => findRememberedNodeIndex(this.stateSignal()));

  constructor(reference: NoteReference, diskText: string, activeNodeIndex: number) {
    this.reference = reference;
    this.key = getTreeItemKey(reference.bookId, reference.noteId);
    this.diskTextSignal = signal(diskText);
    this.diskText = this.diskTextSignal.asReadonly();
    this.noteEditor = new NoteEditor(createEditorState(diskText, activeNodeIndex));
    this.stateSignal = signal(this.noteEditor.state);
    this.state = this.stateSignal.asReadonly();
  }

  execute(command: EditorCommand): void {
    this.noteEditor.execute(command);
    this.publishState();
  }

  /** See `NoteEditor.typeText`. */
  typeText(text: string, anchorOffset: number, focusOffset: number): void {
    this.noteEditor.typeText(text, anchorOffset, focusOffset);
    this.publishState();
  }

  undo(): void {
    this.noteEditor.undo();
    this.publishState();
  }

  redo(): void {
    this.noteEditor.redo();
    this.publishState();
  }

  /** The file has got this text, or the user knows about it and prefers the text in memory. */
  setDiskText(diskText: string | null): void {
    this.diskTextSignal.set(diskText);
  }

  private publishState(): void {
    this.stateSignal.set(this.noteEditor.state);
  }
}

/** Removes differences that do not matter, for example in line endings. */
export function normalizeNoteText(text: string): string {
  return serializeNote(parseNodes(text));
}
