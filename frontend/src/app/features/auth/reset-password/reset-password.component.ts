import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { evaluatePassword, passwordRulesMet, PasswordRules } from '../../../shared/validators/password.validator';

@Component({
  selector: 'app-reset-password',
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

        @if (!done()) {
          <h1>Reset your password</h1>
          <p class="subtitle">Enter your new password below.</p>

          <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
            <div class="form-field">
              <label class="form-field__label" for="newPassword">New password</label>
              <div class="form-field__input-wrap">
                <input
                  id="newPassword"
                  type="password"
                  class="form-field__input"
                  [class.is-invalid]="isInvalid('newPassword')"
                  formControlName="newPassword"
                  autocomplete="new-password"
                  placeholder="Enter new password"
                />
              </div>
              @if (isInvalid('newPassword')) {
                <div class="form-field__error">
                  @if (hasError('newPassword', 'required')) {
                    Password is required
                  } @else if (hasError('newPassword', 'minlength')) {
                    Password must be at least 8 characters
                  } @else if (hasError('newPassword', 'pattern')) {
                    Must include uppercase, lowercase, and a number
                  }
                </div>
              }
              @if (passwordStrength()) {
                <div class="password-strength">
                  <div class="password-strength__bar"
                    [class.is-weak]="!passwordRulesMet()!"
                    [class.is-medium]="passwordRulesMet()! && !passwordStrength()!.hasNumber"
                    [class.is-strong]="passwordRulesMet()!"
                  ></div>
                  <span class="password-strength__label">
                    @if (passwordRulesMet()!) {
                      Strong
                    } @else {
                      Weak
                    }
                  </span>
                </div>
              }
            </div>

            <div class="form-field">
              <label class="form-field__label" for="confirmPassword">Confirm password</label>
              <div class="form-field__input-wrap">
                <input
                  id="confirmPassword"
                  type="password"
                  class="form-field__input"
                  [class.is-invalid]="isInvalid('confirmPassword')"
                  formControlName="confirmPassword"
                  autocomplete="new-password"
                  placeholder="Confirm new password"
                />
              </div>
              @if (isInvalid('confirmPassword')) {
                <div class="form-field__error">
                  @if (hasError('confirmPassword', 'required')) {
                    Please confirm your password
                  } @else if (hasError('confirmPassword', 'passwordMismatch')) {
                    Passwords do not match
                  }
                </div>
              }
            </div>

            <button type="submit" class="btn btn--primary btn--block" [disabled]="loading()">
              @if (loading()) {
                <app-loading-spinner variant="light" label="Resetting" />
                <span>Resetting&hellip;</span>
              } @else {
                <span>Reset password</span>
              }
            </button>
          </form>
        } @else {
          <div style="font-size: 48px; margin-bottom: 12px;">&#10004;&#65039;</div>
          <h1 style="margin: 0 0 8px;">Password reset!</h1>
          <p class="subtitle">Your password has been updated. You can now sign in with your new password.</p>
          <a routerLink="/login" class="btn btn--primary btn--block">Sign in</a>
        }

        <p class="auth-card__footer">
          <a routerLink="/login">Back to sign in</a>
        </p>
      </div>
    </div>
  `,
  styles: [],
})
export class ResetPasswordComponent {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly loading = signal(false);
  readonly done = signal(false);
  readonly passwordStrength = signal<PasswordRules | null>(null);
  readonly passwordRulesMet = signal<boolean>(false);

  readonly form: FormGroup = this.fb.group({
    newPassword: ['', [Validators.required, Validators.minLength(8)]],
    confirmPassword: ['', [Validators.required]],
  });

  constructor() {
    this.form.get('newPassword')!.valueChanges.subscribe((val: string) => {
      if (val) {
        const rules = evaluatePassword(val);
        this.passwordStrength.set(rules);
        this.passwordRulesMet.set(passwordRulesMet(rules));
      } else {
        this.passwordStrength.set(null);
        this.passwordRulesMet.set(false);
      }
      this.form.get('confirmPassword')!.updateValueAndValidity();
    });

    this.form.get('confirmPassword')!.setValidators([
      Validators.required,
      (control) => {
        const pw = this.form.get('newPassword')?.value;
        return control.value === pw ? null : { passwordMismatch: true };
      },
    ]);
  }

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

    const token = this.route.snapshot.queryParamMap.get('token');
    if (!token) {
      this.toast.error('Invalid reset link. Please request a new one.');
      return;
    }

    this.loading.set(true);
    const { newPassword, confirmPassword } = this.form.value as {
      newPassword: string;
      confirmPassword: string;
    };

    this.auth.resetPassword(token, newPassword, confirmPassword).subscribe({
      next: () => {
        this.loading.set(false);
        this.done.set(true);
        this.toast.success('Password reset successful!');
      },
      error: (err: { message?: string }) => {
        this.loading.set(false);
        this.toast.error(err.message ?? 'Could not reset password');
      },
    });
  }
}
