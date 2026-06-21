import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';

@Component({
  selector: 'app-unverified-email',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule, RouterLink, LoadingSpinnerComponent],
  template: `
    <div class="auth-shell">
      <div class="auth-card" style="text-align: center;">
        <div class="auth-card__brand" style="justify-content: center;">
          <span class="logo">&#128274;</span>
          <span>SimpleAuth</span>
        </div>

        <div style="font-size: 48px; margin-bottom: 12px;">&#9993;&#65039;</div>
        <h1 style="margin: 0 0 8px;">Verify your email</h1>
        <p class="subtitle">
          We sent a verification link to <strong>{{ email() }}</strong>.
          Please check your inbox and click the link to activate your account.
        </p>

        @if (resent()) {
          <div class="card" style="padding: 14px; margin-bottom: 16px;">
            <p class="form-field__hint" style="margin: 0;">A new verification email has been sent.</p>
          </div>
        }

        @if (!resent()) {
          <button
            type="button"
            class="btn btn--ghost btn--block"
            [disabled]="sending()"
            (click)="resend()"
          >
            @if (sending()) {
              <app-loading-spinner variant="dark" label="Sending" />
              <span>Sending&hellip;</span>
            } @else {
              <span>Resend verification email</span>
            }
          </button>
        }

        <div style="margin-top: 16px;">
          <a routerLink="/login" class="form-field__hint">Back to sign in</a>
        </div>
      </div>
    </div>
  `,
  styles: [],
})
export class UnverifiedEmailComponent {
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  readonly email = signal('');
  readonly sending = signal(false);
  readonly resent = signal(false);

  constructor() {
    const user = this.auth.user();
    if (user) {
      this.email.set(user.email);
    }
  }

  resend(): void {
    const addr = this.email();
    if (!addr) {
      this.toast.error('No email address available');
      return;
    }

    this.sending.set(true);
    this.auth.resendVerification(addr).subscribe({
      next: () => {
        this.sending.set(false);
        this.resent.set(true);
        this.toast.success('Verification email sent');
      },
      error: (err: { message?: string }) => {
        this.sending.set(false);
        this.toast.error(err.message ?? 'Failed to resend verification email');
      },
    });
  }
}
