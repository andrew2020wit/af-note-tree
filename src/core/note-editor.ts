import { changeText } from './editing-commands';
import { cleanUpInactiveNodes, type EditorState, getActiveNode } from './editor-state';

/** Returns the same state object when there is nothing to do. */
export type EditorCommand = (state: EditorState) => EditorState;

type TypingKind = 'insertion' | 'deletion';

/** An open note with its undo history. */
export class NoteEditor {
  private currentState: EditorState;
  private readonly undoStates: EditorState[] = [];
  private redoStates: EditorState[] = [];
  private lastTypingKind: TypingKind | null = null;

  constructor(initialState: EditorState) {
    this.currentState = initialState;
  }

  get state(): EditorState {
    return this.currentState;
  }

  get canUndo(): boolean {
    return this.undoStates.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStates.length > 0;
  }

  /** Runs a command. It becomes an undo step only if it changes nodes, not the selection. */
  execute(command: EditorCommand): void {
    const nextState = command(this.currentState);

    if (nextState === this.currentState) {
      return;
    }

    this.lastTypingKind = null;
    this.applyState(nextState, true);
  }

  /**
   * Applies text typed by the user to the active node. Consecutive characters of one word
   * form a single undo step.
   */
  typeText(text: string, anchorOffset: number, focusOffset = anchorOffset): void {
    const nextState = changeText(this.currentState, text, anchorOffset, focusOffset);

    if (nextState === this.currentState) {
      return;
    }

    const typingKind = findTypingKind(this.currentState, nextState);
    const isContinuation =
      typingKind !== null &&
      typingKind === this.lastTypingKind &&
      !(typingKind === 'insertion' && isWordStart(nextState));

    this.lastTypingKind = typingKind;
    this.applyState(nextState, !isContinuation);
  }

  undo(): void {
    const previousState = this.undoStates.pop();

    if (previousState) {
      this.redoStates.push(this.currentState);
      this.currentState = previousState;
      this.lastTypingKind = null;
    }
  }

  redo(): void {
    const nextState = this.redoStates.pop();

    if (nextState) {
      this.undoStates.push(this.currentState);
      this.currentState = nextState;
      this.lastTypingKind = null;
    }
  }

  private applyState(nextState: EditorState, isUndoStep: boolean): void {
    if (nextState.nodes !== this.currentState.nodes) {
      this.redoStates = [];

      if (isUndoStep) {
        this.undoStates.push(this.currentState);
      }
    }

    this.currentState = cleanUpInactiveNodes(nextState);
  }
}

/** Recognizes one character typed or deleted at the cursor. */
function findTypingKind(previousState: EditorState, nextState: EditorState): TypingKind | null {
  const { selection } = previousState;

  if (selection.kind === 'nodes' || selection.anchorOffset !== selection.focusOffset) {
    return null;
  }

  const lengthChange =
    getActiveNode(nextState).text.length - getActiveNode(previousState).text.length;

  if (lengthChange === 1) {
    return 'insertion';
  }

  return lengthChange === -1 ? 'deletion' : null;
}

function isWordStart(state: EditorState): boolean {
  if (state.selection.kind === 'nodes') {
    return false;
  }

  const lastCharacters = getActiveNode(state).text.slice(0, state.selection.focusOffset).slice(-2);

  return /^\s\S$/.test(lastCharacters);
}
