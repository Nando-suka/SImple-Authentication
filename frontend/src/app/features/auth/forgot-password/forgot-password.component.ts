import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';

const EMAIL_REGEX = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

@Component({
  selector: 'app-forgot-password',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, LoadingSpinnerComponent],
  template: `
    <div class="auth-shell">
      <div class="auth-card">
        <div class="auth-card__brand">
          <span class="logo">&#128274;</span>
          <span>SimpleAuth</span>
        </div>

        <h1>Forgot your password?</h1>
        <p class="subtitle">
          Enter the email associated with your account and we&rsquo;ll send a reset link.
        </p>

        @if (!sent()) {
          <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
            <div class="form-field">
              <label class="form-field__label" for="email">Email</label>
              <div class="form-field__input-wrap">
                <input
                  id="email"
                  type="email"
                  class="form-field__input"
                  [class.is-invalid]="isInvalid('email')"
                  formControlName="email"
                  autocomplete="email"
                  placeholder="you@example.com"
                />
              </div>
              @if (isInvalid('email')) {
                <div class="form-field__error">
                  @if (hasError('email', 'required')) {
                    Email is required
                  } @else if (hasError('email', 'pattern')) {
                    Please enter a valid email address
                  }
                </div>
              }
            </div>

            <button type="submit" class="btn btn--primary btn--block" [disabled]="loading()">
              @if (loading()) {
                <app-loading-spinner variant="light" label="Sending" />
                <span>Sending&hellip;</span>
              } @else {
                <span>Send reset link</span>
              }
            </button>
          </form>
        } @else {
          <div class="card" style="padding: 18px;">
            <p class="form-field__hint" style="margin: 0;">
              If an account exists for that address, a reset link is on its way.
              Check your inbox in a few minutes.
            </p>
          </div>
        }

        <p class="auth-card__footer">
          Remembered it? <a routerLink="/login">Back to sign in</a>
        </p>
      </div>
    </div>
  `,
  styles: [],
})
export class ForgotPasswordComponent {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  readonly loading = signal(false);
  readonly sent = signal(false);
  readonly form: FormGroup = this.fb.group({
    email: ['', [Validators.required, Validators.pattern(EMAIL_REGEX)]],
  });

  isInvalid(controlName: string): boolean {
    const ctrl = this.form.get(controlName);
    return !!ctrl && ctrl.invalid && (ctrl.touched || ctrl.dirty);
  }

  hasError(controlName: string, errorKey: string): boolean {
    const ctrl = this.form.get(controlName);
    return !!ctrl && ctrl.touched && ctrl.hasError(errorKey);
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.loading.set(true);
    const { email } = this.form.value as { email: string };

    this.auth.forgotPassword({ email }).subscribe({
      next: () => {
        this.loading.set(false);
        this.sent.set(true);
        this.toast.success('If the email exists, a reset link has been sent.');
      },
      error: (err: { message?: string }) => {
        this.loading.set(false);
        this.toast.error(err.message ?? 'Could not process request');
      },
    });
  }
}
