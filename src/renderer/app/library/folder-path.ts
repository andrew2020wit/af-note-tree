import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** A long path wraps after its separators, and inside a name only when there is no other way. */
@Component({
  selector: 'app-folder-path',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Line breaks in the template would become spaces inside the path.
  template: `
    <!-- prettier-ignore -->
    <span>@for (part of parts(); track $index) {{{ part }}<wbr />}</span>
  `,
  styles: `
    :host {
      min-width: 0;
      overflow-wrap: anywhere;
    }
  `,
})
export class FolderPath {
  readonly path = input.required<string>();

  protected readonly parts = computed(() => this.path().split(/(?<=[\\/])/));
}
