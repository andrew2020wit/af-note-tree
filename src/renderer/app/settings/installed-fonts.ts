import { DOCUMENT, inject, Injectable, signal } from '@angular/core';

/** Local Font Access API. TypeScript does not know it yet. */
interface FontAccessWindow {
  queryLocalFonts?: () => Promise<{ family: string }[]>;
}

/** Fonts of the system. Reading them takes a moment, so it is done when they are needed. */
@Injectable({ providedIn: 'root' })
export class InstalledFonts {
  private readonly window = inject(DOCUMENT).defaultView as FontAccessWindow | null;
  private readonly namesSignal = signal<readonly string[]>([]);

  /** Sorted. Empty until they are loaded, or when the system does not tell them. */
  readonly names = this.namesSignal.asReadonly();

  async load(): Promise<void> {
    try {
      const fonts = (await this.window?.queryLocalFonts?.()) ?? [];
      const names = new Set(fonts.map((font) => font.family));
      this.namesSignal.set([...names].sort((first, second) => first.localeCompare(second)));
    } catch (error) {
      // The current font still works, and any other can be written in the settings file.
      console.error('Could not read the list of fonts', error);
    }
  }
}
