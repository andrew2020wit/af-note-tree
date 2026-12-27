import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { getPictureUrl } from '../../../shared/background-picture';
import type { BackgroundPicture } from '../../../shared/settings';
import { Icon } from '../icon/icon';

/** A button that shows the current picture and opens the dialog for another one. */
@Component({
  selector: 'app-picture-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <button
      type="button"
      [id]="fieldId()"
      [title]="picture()?.originalName ?? ''"
      [attr.aria-label]="label()"
      [attr.aria-busy]="isBusy()"
      (click)="chooseRequested.emit()"
    >
      @if (picture(); as picture) {
        @if (isBroken()) {
          <app-icon name="warning" />
        } @else {
          <!-- Transparent parts show the background color, like in the note. -->
          <span class="preview" [style.background-color]="backgroundColor()">
            <img alt="" [src]="url()" [style.opacity.%]="strength()" />
          </span>
        }
        <span class="name">{{ picture.originalName }}</span>
      } @else {
        <span class="name">{{ isBusy() ? 'Opening…' : 'Choose…' }}</span>
      }
    </button>
  `,
  styleUrl: './picture-field.css',
})
export class PictureField {
  readonly fieldId = input.required<string>();
  readonly name = input.required<string>();
  readonly picture = input.required<BackgroundPicture | null>();
  readonly backgroundColor = input.required<string>();
  /** In percent. */
  readonly strength = input.required<number>();
  /** The copy of the picture is missing or damaged. */
  readonly isBroken = input.required<boolean>();
  readonly isBusy = input.required<boolean>();
  readonly chooseRequested = output();

  protected readonly url = computed(() => {
    const picture = this.picture();

    return picture && getPictureUrl(picture.fileName);
  });

  protected readonly label = computed(() => {
    const picture = this.picture();

    return picture
      ? `${this.name()}: ${picture.originalName}. Choose another one`
      : `${this.name()}: choose a file`;
  });
}
