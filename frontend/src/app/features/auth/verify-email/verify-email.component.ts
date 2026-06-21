import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';

@Component({
  selector: 'app-verify-email',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, RouterLink, LoadingSpinnerComponent],
  template: `
    <div class="auth-shell">
      <div class="auth-card" style="text-align: center;">
        <div class="auth-card__brand" style="justify-content: center;">
          <span class="logo">&#128274;</span>
          <span>SimpleAuth</span>
        </div>

        @if (loading()) {
          <app-loading-spinner variant="dark" label="Verifying your email" />
          <p class="form-field__hint" style="margin-top: 12px;">Verifying your email&hellip;</p>
        } @else if (success()) {
          <div style="font-size: 48px; margin-bottom: 12px;">&#10004;&#65039;</div>
          <h1 style="margin: 0 0 8px;">Email verified!</h1>
          <p class="subtitle">Your email address has been confirmed. You can now use all features.</p>
          <a routerLink="/login" class="btn btn--primary btn--block">Sign in to your account</a>
        } @else {
          <div style="font-size: 48px; margin-bottom: 12px;">&#10060;</div>
          <h1 style="margin: 0 0 8px;">Verification failed</h1>
          <p class="subtitle">{{ errorMessage() }}</p>
          <a routerLink="/login" class="btn btn--primary btn--block">Back to sign in</a>
        }
      </div>
    </div>
  `,
  styles: [],
})
export class VerifyEmailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  readonly loading = signal(true);
  readonly success = signal(false);
  readonly errorMessage = signal('This verification link is invalid or has expired.');

  ngOnInit(): void {
    const token = this.route.snapshot.queryParamMap.get('token');
    if (!token) {
      this.loading.set(false);
      this.success.set(false);
      this.errorMessage.set('No verification token provided.');
      return;
    }

    this.auth.verifyEmail(token).subscribe({
      next: () => {
        this.loading.set(false);
        this.success.set(true);
        this.toast.success('Email verified successfully!');
      },
      error: (err: { message?: string }) => {
        this.loading.set(false);
        this.success.set(false);
        this.errorMessage.set(err.message ?? 'Verification failed.');
      },
    });
  }
}
