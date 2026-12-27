import { computed, effect, linkedSignal, type Signal, signal } from '@angular/core';

import type { EditorState } from '../../../core';
import type { OpenNote } from './open-note';

interface NoteContent {
  note: OpenNote;
  nodes: EditorState['nodes'];
}

/** Tells when the user has not typed for a while. Moving the cursor is not typing. */
export class TypingPause {
  private readonly note: Signal<OpenNote>;
  /** A new object after every change of the text. Another note on the screen is not a change. */
  private readonly lastTyping = linkedSignal<NoteContent, object>({
    source: () => {
      const note = this.note();

      return { note, nodes: note.state().nodes };
    },
    computation: ({ note, nodes }, previous) =>
      previous && (previous.source.note !== note || previous.source.nodes === nodes)
        ? previous.value
        : {},
  });
  /** The typing after which the pause has come. After any other the user is still typing. */
  private readonly finishedTyping = signal<object | null>(null);

  readonly isActive = computed(() => this.finishedTyping() === this.lastTyping());

  /** Needs an injection context. */
  constructor(note: Signal<OpenNote>, delaySeconds: Signal<number>) {
    this.note = note;

    effect((onCleanup) => {
      const lastTyping = this.lastTyping();

      if (this.isActive()) {
        return;
      }

      const timeoutId = setTimeout(
        () => this.finishedTyping.set(lastTyping),
        delaySeconds() * 1000,
      );
      onCleanup(() => clearTimeout(timeoutId));
    });
  }

  /** Something is typed that the note does not have yet. */
  interrupt(): void {
    this.lastTyping.set({});
  }

  startNow(): void {
    this.finishedTyping.set(this.lastTyping());
  }
}
