import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

/** A color with a picker of the browser and its code, which can be copied and pasted. */
@Component({
  selector: 'app-color-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <input
      #picker
      type="color"
      [attr.aria-label]="name() + ': choose from a palette'"
      [value]="shownValue()"
      (input)="accept(picker.value)"
    />
    <input
      #field
      type="text"
      autocomplete="off"
      spellcheck="false"
      maxlength="7"
      [id]="fieldId()"
      [value]="shownValue()"
      (input)="accept(field.value)"
      (change)="field.value = shownValue()"
    />
  `,
  styleUrl: './color-field.css',
})
export class ColorField {
  readonly fieldId = input.required<string>();
  readonly name = input.required<string>();
  /** In the form `#rrggbb`. */
  readonly value = input.required<string>();
  readonly valueChange = output<string>();

  protected readonly shownValue = computed(() => this.value().toLowerCase());

  /** Unfinished text is ignored. */
  protected accept(text: string): void {
    const [, digits] = /^#?([0-9a-f]{6})$/.exec(text.trim().toLowerCase()) ?? [];

    if (digits && `#${digits}` !== this.shownValue()) {
      this.valueChange.emit(`#${digits}`);
    }
  }
}
