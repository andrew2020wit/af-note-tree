import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import type { NumberLimits } from '../../../shared/settings';
import { Icon } from '../icon/icon';

/** A number with buttons. Passes on only values within the limits, already while typing. */
@Component({
  selector: 'app-number-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <!-- With the keyboard the arrows in the field do the same. -->
    <button
      type="button"
      class="icon-button"
      tabindex="-1"
      aria-hidden="true"
      [disabled]="value() <= limits().minimum"
      (mousedown)="$event.preventDefault()"
      (click)="changeByStep(-1)"
    >
      <app-icon name="minus" />
    </button>
    <input
      #field
      type="number"
      [id]="fieldId()"
      [min]="limits().minimum"
      [max]="limits().maximum"
      [step]="step()"
      [value]="value()"
      [attr.aria-describedby]="unitId()"
      (input)="acceptValidValue(field.valueAsNumber)"
      (change)="finishTyping(field)"
    />
    <span class="unit" [id]="unitId()">{{ unit() }}</span>
    <button
      type="button"
      class="icon-button"
      tabindex="-1"
      aria-hidden="true"
      [disabled]="value() >= limits().maximum"
      (mousedown)="$event.preventDefault()"
      (click)="changeByStep(1)"
    >
      <app-icon name="plus" />
    </button>
  `,
  styleUrl: './number-field.css',
})
export class NumberField {
  readonly fieldId = input.required<string>();
  readonly value = input.required<number>();
  readonly limits = input.required<NumberLimits>();
  readonly step = input(1);
  readonly unit = input.required<string>();
  readonly valueChange = output<number>();

  protected readonly unitId = computed(() => `${this.fieldId()}-unit`);

  /** A number outside the limits may be the beginning of a valid one. */
  protected acceptValidValue(value: number): void {
    if (value >= this.limits().minimum && value <= this.limits().maximum) {
      this.valueChange.emit(value);
    }
  }

  protected finishTyping(field: HTMLInputElement): void {
    const { valueAsNumber } = field;
    const value = Number.isNaN(valueAsNumber) ? this.value() : this.bringIntoLimits(valueAsNumber);
    field.value = String(value);

    if (value !== this.value()) {
      this.valueChange.emit(value);
    }
  }

  /** Goes to the next round value. */
  protected changeByStep(direction: -1 | 1): void {
    const step = this.step();
    const position = this.value() / step;
    const nextPosition =
      direction === 1 ? Math.floor(position + 0.001) + 1 : Math.ceil(position - 0.001) - 1;
    this.valueChange.emit(this.bringIntoLimits(nextPosition * step));
  }

  private bringIntoLimits(value: number): number {
    const { minimum, maximum } = this.limits();

    return Math.min(Math.max(value, minimum), maximum);
  }
}
