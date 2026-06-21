import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'app-loading-spinner',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span
      class="spinner"
      [class.spinner--dark]="variant() === 'dark'"
      [attr.aria-label]="label()"
      role="status"
    ></span>
  `,
  styles: [`:host { display: inline-flex; align-items: center; }`],
})
export class LoadingSpinnerComponent {
  readonly variant = input<'light' | 'dark'>('light');
  readonly label = input<string>('Loading');
}
