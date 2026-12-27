import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
} from '@angular/core';

import { Icon } from '../icon/icon';

/** One setting: its name, a way back to the default, and the control as the content. */
@Component({
  selector: 'app-setting-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <label [for]="controlId()">{{ label() }}</label>
    <!-- Next to the name on the screen, but the keyboard gets to the control first. -->
    <div class="control"><ng-content /></div>
    @if (isChanged()) {
      <button
        type="button"
        class="icon-button"
        [title]="resetLabel()"
        [attr.aria-label]="resetLabel()"
        (click)="reset()"
      >
        <app-icon name="reset" />
      </button>
    }
  `,
  styles: `
    :host {
      display: flex;
      align-items: center;
      gap: 4px;
      min-height: 36px;
    }

    label {
      min-width: 0;
      padding: 6px 0;
    }

    .control {
      order: 1;
      margin-left: auto;
    }

    .icon-button {
      width: 24px;
      height: 24px;
    }

    app-icon {
      width: 14px;
      height: 14px;
    }
  `,
})
export class SettingRow {
  readonly label = input.required<string>();
  /** Of the control in the content. */
  readonly controlId = input.required<string>();
  readonly isChanged = input.required<boolean>();
  /** What the setting returns to, for example `15 px`. */
  readonly defaultText = input.required<string>();
  readonly resetRequested = output();

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly resetLabel = computed(
    () => `Reset “${this.label()}” to the default: ${this.defaultText()}`,
  );

  protected reset(): void {
    // The button is about to disappear, and the keyboard needs a place to go on from.
    this.element.querySelector<HTMLElement>(`#${this.controlId()}`)?.focus();
    this.resetRequested.emit();
  }
}
