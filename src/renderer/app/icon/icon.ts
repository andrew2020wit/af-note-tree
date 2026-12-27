import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Outlines in a 16 × 16 box. */
const iconPaths = {
  newBook:
    'M8 14H5a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 5 2h7.5v5.5M3.5 12.5A1.5 1.5 0 0 1 5 11h3M12 10v5M9.5 12.5h5',
  newNote: 'M7.5 14h-4V2h6L12.5 5v2.5M12 10v5M9.5 12.5h5',
  newNestedNote: 'M3 2v8.5h4M3 5.5h4M9.5 3.5h4.5v4H9.5zM12 10v5M9.5 12.5h5',
  rename: 'M10.5 3.5l2 2L6 12l-2.5.5L4 10zM8.5 14h5',
  delete: 'M3 4.5h10M6.5 4.5V2.5h3v2M4.5 4.5l.5 9h6l.5-9M7 7v4M9 7v4',
  undo: 'M5.5 3L2.5 6l3 3M2.5 6H10a3.5 3.5 0 0 1 0 7H6',
  redo: 'M10.5 3l3 3-3 3M13.5 6H6a3.5 3.5 0 0 0 0 7h4',
  chevron: 'M6 4l4 4-4 4',
  warning: 'M8 2.5l6 11H2zM8 6.5v3.5M8 11.7v.1',
  close: 'M4 4l8 8M12 4l-8 8',
  save: 'M3 2.5h8l2.5 2.5v8.5h-11v-11zM5 2.5v3.5h5V2.5M5 13.5V9h6v4.5',
  search: 'M7 2.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9M10.3 10.3l3.7 3.7',
  focusMode:
    'M5.5 2.5h-3v3M10.5 2.5h3v3M5.5 13.5h-3v-3M10.5 13.5h3v-3M8 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4',
  folder: 'M2 12.5v-9h4l1.5 2H14v7z',
  settings:
    'M2 5h5.5M11.5 5H14M9.5 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4M2 11h2.5M8.5 11H14M6.5 9a2 2 0 1 0 0 4 2 2 0 0 0 0-4',
  reset: 'M3 3v3.5h3.5M3.2 6.3a5.3 5.3 0 1 1-.4 3.4',
  minus: 'M4 8h8',
  plus: 'M4 8h8M8 4v8',
} as const;

export type IconName = keyof typeof iconPaths;

/** Decorative: the element that has the icon needs its own accessible name. */
@Component({
  selector: 'app-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path [attr.d]="path()" />
    </svg>
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
      width: 16px;
      height: 16px;
    }

    svg {
      width: 100%;
      height: 100%;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.25;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
  `,
})
export class Icon {
  readonly name = input.required<IconName>();

  protected readonly path = computed(() => iconPaths[this.name()]);
}
