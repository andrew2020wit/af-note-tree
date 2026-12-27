import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';

import { ModalDialog } from '../modal/modal-dialog';
import { Confirmation } from './confirmation';

@Component({
  selector: 'app-confirmation-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ModalDialog],
  templateUrl: './confirmation-dialog.html',
})
export class ConfirmationDialog {
  private readonly confirmation = inject(Confirmation);

  protected readonly request = this.confirmation.request;
  protected readonly isOpen = computed(() => this.request() !== null);

  protected answer(isConfirmed: boolean): void {
    this.confirmation.answer(isConfirmed);
  }
}
