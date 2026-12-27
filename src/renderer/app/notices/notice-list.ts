import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { Icon } from '../icon/icon';
import { Notices } from './notices';

@Component({
  selector: 'app-notice-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    @for (notice of notices(); track notice.id) {
      <div class="notice" role="alert">
        <app-icon name="warning" />
        <p>{{ notice.text }}</p>
        <button
          type="button"
          class="icon-button"
          title="Close"
          aria-label="Close the message"
          (click)="dismiss(notice.id)"
        >
          <app-icon name="close" />
        </button>
      </div>
    }
  `,
  styleUrl: './notice-list.css',
})
export class NoticeList {
  private readonly noticesState = inject(Notices);

  protected readonly notices = this.noticesState.notices;

  protected dismiss(noticeId: number): void {
    this.noticesState.dismiss(noticeId);
  }
}
