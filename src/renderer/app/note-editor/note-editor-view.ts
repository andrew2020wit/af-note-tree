import {
  afterRenderEffect,
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  type ElementRef,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import {
  deleteSelection,
  type EditorState,
  findLastWord,
  findVisibleNodeIndexes,
  getActiveNode,
  getSelectedNodeRange,
  getSelectionMarkup,
  getSelectionText,
  getTextRange,
  hasChildren,
  isTypingBold,
  pasteMarkup,
  pasteText,
  type Range,
  selectText,
} from '../../../core';
import { NoteAppearance } from '../appearance/note-appearance';
import { getShortcut } from '../keyboard';
import { KeyboardLanguage } from '../keyboard-language/keyboard-language';
import { SettingsState } from '../settings/settings-state';
import { BookWords } from '../word-completion/book-words';
import { type CursorDetails, CursorNavigation } from './cursor-navigation';
import { findShortcutCommand, type VisibilityCommand } from './editor-shortcuts';
import { MouseSelection } from './mouse-selection';
import { NodeText, readSelection, readText, writeSelection, writeText } from './node-text';
import { type DrawnNote, NoteLayout } from './note-layout';
import { ShownPlaces } from './shown-places';
import type { OpenNote } from './open-note';
import { type DropPlace, SelectionDrag } from './selection-drag';
import { isOnText, type TextPlace } from './text-geometry';
import { TypingPause } from './typing-pause';

interface ComposedNode {
  note: OpenNote;
  nodeIndex: number;
}

/** The rest of the word that the user is typing. */
interface Completion {
  text: string;
  /** Valid only for this state, so any other change removes the suggestion. */
  state: EditorState;
}

/** A word for which the user does not want suggestions. */
interface DismissedWord {
  nodeId: number;
  start: number;
}

const noNodes: Range = { start: 0, end: 0 };

/** The clipboard has the format only for this application. Others get text without tags. */
const markupClipboardType = 'application/x-af-note-tree';

/** Changes that the browser may make in the active node by itself. */
const nativeInputPattern =
  /^(insertText|insertReplacementText|insertCompositionText|insertFromComposition|delete(Content|Word|SoftLine|HardLine|EntireSoftLine|CompositionText).*)$/;

/**
 * The editor of one note. The browser edits only the text of the active node, which keeps
 * input methods working. Everything else goes through commands of the core.
 */
@Component({
  selector: 'app-note-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NodeText],
  templateUrl: './note-editor-view.html',
  styleUrl: './note-editor-view.css',
  host: {
    '(document:selectionchange)': 'followPageSelection()',
    '(document:mousemove)': 'handleMouseMove($event)',
    '(document:mouseup)': 'handleMouseUp($event)',
    '(window:resize)': 'handleResize()',
  },
})
export class NoteEditorView {
  readonly note = input.required<OpenNote>();
  readonly name = input.required<string>();

  private readonly applicationRef = inject(ApplicationRef);
  private readonly keyboardLanguage = inject(KeyboardLanguage);
  private readonly bookWords = inject(BookWords);
  private readonly shownPlaces = inject(ShownPlaces);
  private readonly scrollArea = viewChild.required<ElementRef<HTMLElement>>('scrollArea');
  private readonly scrollBarSurface =
    viewChild.required<ElementRef<HTMLElement>>('scrollBarSurface');
  private readonly article = viewChild.required<ElementRef<HTMLElement>>('article');
  private readonly spaceAbove = viewChild.required<ElementRef<HTMLElement>>('spaceAbove');
  private readonly spaceBelow = viewChild.required<ElementRef<HTMLElement>>('spaceBelow');
  private readonly nodeListElement = viewChild.required<ElementRef<HTMLElement>>('nodeList');
  private readonly cursorElement = viewChild.required<ElementRef<HTMLElement>>('cursor');
  private readonly completionElement = viewChild.required<ElementRef<HTMLElement>>('completion');
  private readonly languageMarker = viewChild.required<ElementRef<HTMLElement>>('languageMarker');
  private readonly dropMark = viewChild.required<ElementRef<HTMLElement>>('dropMark');
  protected readonly layout = computed(
    () =>
      new NoteLayout(
        {
          scrollArea: this.scrollArea().nativeElement,
          scrollBarSurface: this.scrollBarSurface().nativeElement,
          article: this.article().nativeElement,
          spaceAbove: this.spaceAbove().nativeElement,
          spaceBelow: this.spaceBelow().nativeElement,
          nodeList: this.nodeListElement().nativeElement,
          cursor: this.cursorElement().nativeElement,
          completion: this.completionElement().nativeElement,
          languageMarker: this.languageMarker().nativeElement,
          dropMark: this.dropMark().nativeElement,
        },
        this.shownPlaces,
      ),
  );

  /** Valid only for the state in it. */
  private readonly cursorDetails = signal<(CursorDetails & { state: EditorState }) | null>(null);
  /** The node with unfinished text of an input method. The state does not have it yet. */
  private composedNode: ComposedNode | null = null;
  private readonly completion = signal<Completion | null>(null);
  private dismissedWord: DismissedWord | null = null;

  protected readonly settings = inject(SettingsState).settings;
  private readonly noteAppearance = inject(NoteAppearance);
  protected readonly fontFamily = this.noteAppearance.fontFamily;
  protected readonly pictureLayers = this.noteAppearance.pictureLayers;
  protected readonly isParent = hasChildren;
  protected readonly isFocused = signal(false);
  protected readonly isDragging = signal(false);
  protected readonly state = computed(() => this.note().state());
  private readonly isFocusModeOn = computed(() => this.settings().isFocusModeEnabled);

  protected readonly visibleNodeIndexes = computed(() => {
    const { nodes, activeNodeIndex } = this.state();

    return new Set(findVisibleNodeIndexes(nodes, activeNodeIndex, this.isFocusModeOn()));
  });

  protected readonly selectedRange = computed(() =>
    this.state().selection.kind === 'nodes' ? getSelectedNodeRange(this.state()) : noNodes,
  );

  /** Like in other editors, selected text is shown without the cursor. */
  protected readonly isCursorShown = computed(() => {
    const { selection } = this.state();

    return selection.kind === 'text' && selection.anchorOffset === selection.focusOffset;
  });

  private readonly typingPause = new TypingPause(
    this.note,
    computed(() => this.settings().languageMarkerSeconds),
  );

  /** `null` when there is nothing to suggest. */
  protected readonly shownCompletion = computed(() => {
    const completion = this.completion();

    return completion?.state === this.state() && this.isFocused() ? completion.text : null;
  });

  protected readonly isCompletionBold = computed(() => isTypingBold(this.state()));

  /** `null` hides the marker. */
  protected readonly shownLanguage = computed(() =>
    this.typingPause.isActive() &&
    this.isCursorShown() &&
    this.isFocused() &&
    !this.isDragging() &&
    this.shownCompletion() === null
      ? this.keyboardLanguage.shownLanguage()
      : null,
  );

  private readonly mouseSelection = new MouseSelection({
    getState: () => this.state(),
    getScrollArea: () => this.scrollArea().nativeElement,
    findPlace: (x, y) => this.layout().nodeList.findPlace(x, y, this.state().nodes.length),
    getNodeTop: (nodeIndex) =>
      this.layout().nodeList.getTextElement(nodeIndex).getBoundingClientRect().top,
    run: (command, place) => this.run(command, place && { isAtLineEnd: false, x: null, ...place }),
  });

  private readonly selectionDrag = new SelectionDrag({
    getState: () => this.state(),
    getScrollArea: () => this.scrollArea().nativeElement,
    isOnSelection: (event) => this.isOnSelection(event),
    findPlace: (x, y) => this.layout().nodeList.findPlace(x, y, this.state().nodes.length),
    findNodeIndexBelow: (y) =>
      this.layout().nodeList.findNodeIndexBelow(y, this.state().nodes.length),
    getIndent: () => this.settings().childIndent,
    isFocusModeOn: () => this.isFocusModeOn(),
    showDropPlace: (dropPlace) => this.showDropPlace(dropPlace),
    run: (command) => this.run(command),
    click: (event) => {
      this.mouseSelection.start(event);
      this.mouseSelection.finish();
    },
  });

  private readonly cursorNavigation = new CursorNavigation({
    getState: () => this.state(),
    isFocusModeOn: () => this.isFocusModeOn(),
    getNodeList: () => this.layout().nodeList,
    getScrollArea: () => this.scrollArea().nativeElement,
    getPlace: () => this.getPlace(),
    getKeptX: () => this.getCursorDetails()?.x ?? null,
    getMovingEndRect: () => this.layout().getMovingEndRect(this.getDrawnNote()),
    run: (command, details) => this.run(command, details),
  });

  constructor() {
    let drawnNote: OpenNote | null = null;

    afterRenderEffect(() => {
      this.layout().update(
        this.getDrawnNote(),
        this.mouseSelection.isActive || this.selectionDrag.isActive,
      );

      if (this.note() !== drawnNote) {
        drawnNote = this.note();

        // The browser has lost its cursor together with the text of the previous note.
        if (untracked(this.isFocused)) {
          this.focus();
        }
      }
    });

    afterRenderEffect(() => {
      if (this.shownLanguage() !== null) {
        this.layout().placeCursor(untracked(() => this.getDrawnNote()));
      }
    });

    effect(() => {
      // The user has stopped typing to switch the keyboard, and wants to see the result.
      if (this.keyboardLanguage.shownLanguage() !== null && !this.composedNode) {
        untracked(() => this.typingPause.startNow());
      }
    });

    effect(() => {
      const completion = this.completion();

      // Undo brings back the same state, but the suggestion must not come back with it.
      if (completion && completion.state !== this.state()) {
        this.completion.set(null);
      }
    });

    effect(() => {
      this.note();
      // Ids of nodes are the same in every note.
      this.dismissedWord = null;
      // The mouse was working with another note.
      untracked(() => this.stopMouse());
    });

    afterRenderEffect((onCleanup) => {
      // The text wraps in another way when the width changes.
      const resizeObserver = new ResizeObserver(() => this.handleResize());
      resizeObserver.observe(this.nodeListElement().nativeElement);
      onCleanup(() => resizeObserver.disconnect());
    });

    inject(DestroyRef).onDestroy(() => this.stopMouse());
  }

  /** Lets the user type. Also brings the page in line with the state after a change. */
  focus(): void {
    const state = this.state();
    const { selection } = state;

    if (selection.kind === 'nodes') {
      this.nodeListElement().nativeElement.focus({ preventScroll: true });
      document.getSelection()?.removeAllRanges();

      return;
    }

    const textElement = this.getActiveTextElement();

    if (document.activeElement !== textElement) {
      textElement.focus({ preventScroll: true });
    }

    writeText(textElement, getActiveNode(state));
    writeSelection(textElement, selection);
  }

  /**
   * The focus also leaves for a moment when another node becomes active. Waiting for the end
   * of the current action avoids drawing the whole note without the focus in between.
   */
  protected updateFocusLater(): void {
    queueMicrotask(() => {
      const { activeElement } = document;
      this.isFocused.set(
        document.hasFocus() && this.nodeListElement().nativeElement.contains(activeElement),
      );
    });
  }

  protected handleMouseDown(event: MouseEvent): void {
    const scrollArea = this.scrollArea().nativeElement;
    const isOnScrollBar =
      event.clientX >= scrollArea.getBoundingClientRect().left + scrollArea.clientWidth;

    if (event.button === 1 || isOnScrollBar) {
      return;
    }

    // Otherwise the browser would move the focus and select text across nodes.
    event.preventDefault();

    if (event.button === 0) {
      this.interruptComposition();
      this.prepareForInput();

      if (this.selectionDrag.start(event)) {
        // The page has the selection already, but the focus may be somewhere else.
        this.focus();
      } else {
        this.mouseSelection.start(event);
      }
    }
  }

  protected handleMouseMove(event: MouseEvent): void {
    this.mouseSelection.move(event);
    this.selectionDrag.move(event);

    if (event.buttons === 0) {
      // Selected text can be dragged. For selected nodes this is done by the styles.
      const isOnSelectedText = this.state().selection.kind === 'text' && this.isOnSelection(event);
      this.scrollArea().nativeElement.style.cursor = isOnSelectedText ? 'default' : '';
    }
  }

  protected handleMouseUp(event: MouseEvent): void {
    if (event.button === 0) {
      this.mouseSelection.finish();
      this.selectionDrag.finish(event);
    }
  }

  protected handleKeyDown(event: KeyboardEvent): void {
    if (event.isComposing || this.composedNode) {
      return;
    }

    this.prepareForInput();

    const shortcut = getShortcut(event);

    if (this.handleCompletionShortcut(shortcut) || this.handleShortcut(shortcut)) {
      event.preventDefault();
    } else {
      // The browser reports a moved selection a frame later. Our cursor must not lag behind.
      requestAnimationFrame(() => this.followPageSelection());
    }
  }

  protected handleBeforeInput(event: InputEvent): void {
    this.prepareForInput();

    if (event.inputType === 'historyUndo') {
      this.undo();
    } else if (event.inputType === 'historyRedo') {
      this.redo();
    }

    if (!nativeInputPattern.test(event.inputType)) {
      event.preventDefault();
    }
  }

  protected handleInput(): void {
    if (this.composedNode) {
      this.typingPause.interrupt();
      this.layout().placeCursor(this.getDrawnNote());
    } else {
      this.applyTyping();
    }
  }

  /** The state gets the text when the input method has finished with it. */
  protected startComposition(): void {
    this.composedNode = { note: this.note(), nodeIndex: this.state().activeNodeIndex };
    this.completion.set(null);
  }

  protected finishComposition(): void {
    const { composedNode } = this;
    this.composedNode = null;

    // Never put the text into a node that the user was not typing in.
    if (
      composedNode?.note === this.note() &&
      composedNode.nodeIndex === this.state().activeNodeIndex
    ) {
      this.applyTyping();
    }
  }

  protected copySelection(event: ClipboardEvent): void {
    this.prepareForInput();
    const text = getSelectionText(this.state());
    const markup = getSelectionMarkup(this.state());

    if (text !== '') {
      event.preventDefault();
      event.clipboardData?.setData('text/plain', toSystemLineBreaks(text));

      if (markup !== null) {
        event.clipboardData?.setData(markupClipboardType, markup);
      }
    }
  }

  protected cutSelection(event: ClipboardEvent): void {
    this.copySelection(event);

    if (event.defaultPrevented) {
      this.run(deleteSelection);
    }
  }

  protected paste(event: ClipboardEvent): void {
    event.preventDefault();
    this.prepareForInput();
    const markup = event.clipboardData?.getData(markupClipboardType) ?? '';
    const text = event.clipboardData?.getData('text/plain') ?? '';
    // Another program could have put anything there, so the markup is read like the one of a file.
    this.run((state) => (markup === '' ? pasteText(state, text) : pasteMarkup(state, markup)));
  }

  /** The browser moves the cursor inside the active node by itself, for example on Left. */
  protected followPageSelection(): void {
    const state = this.state();
    this.readPageSelection();

    if (this.state() !== state) {
      this.applicationRef.tick();
    }
  }

  protected handleResize(): void {
    if (this.layout().isCurrent(this.state())) {
      this.layout().updateAfterResize(this.getDrawnNote());
    }
  }

  private stopMouse(): void {
    this.mouseSelection.finish();
    this.selectionDrag.cancel();
  }

  private isOnSelection({ target, clientX, clientY }: MouseEvent): boolean {
    const { selection } = this.state();

    if (!(target instanceof Element) || !this.nodeListElement().nativeElement.contains(target)) {
      return false;
    }

    if (selection.kind === 'nodes') {
      return target.closest('.selected') !== null;
    }

    const range = getTextRange(selection);

    return (
      range.start < range.end && isOnText(this.getActiveTextElement(), range, clientX, clientY)
    );
  }

  private showDropPlace(dropPlace: DropPlace | null): void {
    this.isDragging.set(this.selectionDrag.isActive);
    this.layout().showDropPlace(dropPlace, this.state());
  }

  private readPageSelection(): void {
    const state = this.state();

    if (this.composedNode || state.selection.kind === 'nodes' || !this.layout().isCurrent(state)) {
      return;
    }

    const textElement = this.getActiveTextElement();
    const offsets = document.activeElement === textElement ? readSelection(textElement) : null;

    if (offsets) {
      this.note().execute((currentState) =>
        selectText(currentState, offsets.anchorOffset, offsets.focusOffset),
      );
    }
  }

  /**
   * Brings the page and the state in line before a user action. If the note was changed from
   * outside a moment ago, typed text must not get into the node that was there before.
   */
  private prepareForInput(): void {
    if (this.layout().isCurrent(this.state())) {
      this.readPageSelection();
    } else if (!this.composedNode) {
      this.render();
    }
  }

  /** Runs a command and draws the result at once: the next key may already be waiting. */
  private run(command: VisibilityCommand, details?: CursorDetails): void {
    this.note().execute((state) => command(state, this.isFocusModeOn()));
    this.cursorDetails.set(details ? { ...details, state: this.state() } : null);
    this.render();
  }

  private undo(): void {
    this.note().undo();
    this.render();
  }

  private redo(): void {
    this.note().redo();
    this.render();
  }

  private render(): void {
    this.applicationRef.tick();
    this.focus();
  }

  /** Accepts the text of the input method as it is. This happens during the call. */
  private interruptComposition(): void {
    if (this.composedNode && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }

  private applyTyping(): void {
    const textElement = this.getActiveTextElement();
    const text = readText(textElement);
    const offsets = readSelection(textElement);
    const previousLength = getActiveNode(this.state()).text.length;
    this.note().typeText(
      text,
      offsets?.anchorOffset ?? text.length,
      offsets?.focusOffset ?? text.length,
    );
    this.suggestCompletion(text.length > previousLength);
    this.render();
  }

  private suggestCompletion(isTextAdded: boolean): void {
    const state = this.state();
    const { id: nodeId, text } = getActiveNode(state);
    const { selection } = state;
    const isAtEnd =
      selection.kind === 'text' &&
      selection.anchorOffset === text.length &&
      selection.focusOffset === text.length;
    const typedWord = isAtEnd ? findLastWord(text) : null;
    let completionText: string | null = null;

    if (typedWord === null) {
      this.dismissedWord = null;
    } else if (isTextAdded && !this.isDismissed(nodeId, text.length - typedWord.length)) {
      completionText = this.bookWords.findCompletion(this.note(), typedWord);
    }

    this.completion.set(completionText === null ? null : { text: completionText, state });
  }

  private isDismissed(nodeId: number, wordStart: number): boolean {
    const { dismissedWord } = this;

    return dismissedWord?.nodeId === nodeId && dismissedWord.start === wordStart;
  }

  /** Works only with a suggestion that the user sees. Otherwise the keys have their usual meaning. */
  private handleCompletionShortcut(shortcut: string): boolean {
    const completionText = this.shownCompletion();

    if (completionText === null || !this.layout().isCompletionVisible()) {
      return false;
    }

    switch (shortcut) {
      case 'Tab':
        this.run((state) => pasteText(state, completionText));
        return true;
      case 'Escape': {
        const { id: nodeId, text } = getActiveNode(this.state());
        const start = text.length - (findLastWord(text)?.length ?? 0);
        this.dismissedWord = { nodeId, start };
        this.completion.set(null);
        this.applicationRef.tick();
        return true;
      }
      default:
        return false;
    }
  }

  /** Returns `false` to leave the key to the browser. */
  private handleShortcut(shortcut: string): boolean {
    const command = findShortcutCommand(this.state(), shortcut);

    if (command) {
      this.run(command);
      return true;
    }

    switch (shortcut) {
      case 'Tab':
        // There is nothing to accept, but the browser would move the focus out of the note.
        return true;
      case 'Shift+Tab':
        this.run((state) => pasteText(state, this.settings().insertedText));
        return true;
      case 'Ctrl+Z':
        this.undo();
        return true;
      case 'Ctrl+Y':
      case 'Ctrl+Shift+Z':
        this.redo();
        return true;
      default:
        return this.cursorNavigation.handleShortcut(shortcut);
    }
  }

  private getDrawnNote(): DrawnNote {
    return {
      note: this.note(),
      state: this.state(),
      visibleNodeIndexes: this.visibleNodeIndexes(),
      place: (this.composedNode && this.getCompositionPlace()) ?? this.getPlace(),
      settings: this.settings(),
    };
  }

  /** The place of the cursor. */
  private getPlace(): TextPlace {
    const { selection } = this.state();

    return {
      offset: selection.kind === 'text' ? selection.focusOffset : 0,
      isAtLineEnd: this.getCursorDetails()?.isAtLineEnd ?? false,
    };
  }

  private getCursorDetails(): CursorDetails | null {
    const cursorDetails = this.cursorDetails();

    return cursorDetails?.state === this.state() ? cursorDetails : null;
  }

  private getCompositionPlace(): TextPlace | null {
    const offsets = readSelection(this.getActiveTextElement());

    return offsets && { offset: offsets.focusOffset, isAtLineEnd: false };
  }

  private getActiveTextElement(): HTMLElement {
    return this.layout().nodeList.getTextElement(this.state().activeNodeIndex);
  }
}

/** Some Windows programs do not understand other line breaks. */
function toSystemLineBreaks(text: string): string {
  return navigator.userAgent.includes('Windows') ? text.replaceAll('\n', '\r\n') : text;
}
