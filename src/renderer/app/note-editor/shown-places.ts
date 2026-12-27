import { Injectable } from '@angular/core';

import type { EditorState } from '../../../core';
import type { OpenNote } from './open-note';

/** Where a note was scrolled to, given by a node instead of pixels: the text may wrap again. */
export interface ShownPlace {
  /** The last state that was on the screen. */
  state: EditorState;
  nodeId: number;
  /** Distance from the top of the main area to the node. */
  top: number;
  /** The note was not scrolled at all. */
  isAtStart: boolean;
}

/**
 * Places of all notes that were on the screen since the start, so that the user returns to
 * exactly what was there before.
 */
@Injectable({ providedIn: 'root' })
export class ShownPlaces {
  private readonly places = new WeakMap<OpenNote, ShownPlace>();

  get(note: OpenNote): ShownPlace | null {
    return this.places.get(note) ?? null;
  }

  set(note: OpenNote, place: ShownPlace): void {
    this.places.set(note, place);
  }
}
