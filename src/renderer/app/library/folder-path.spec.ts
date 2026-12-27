import { TestBed } from '@angular/core/testing';

import { FolderPath } from './folder-path';

describe('FolderPath', () => {
  it('shows the path without any changes, and lets it wrap after separators', () => {
    const fixture = TestBed.createComponent(FolderPath);
    fixture.componentRef.setInput('path', 'C:\\My notes\\Work');
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.textContent.trim()).toBe('C:\\My notes\\Work');
    expect(element.querySelectorAll('wbr')).toHaveLength(3);
  });
});
