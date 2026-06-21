import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  AbstractControl,
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import {
  evaluatePassword,
  matchFieldValidator,
  PasswordRules,
  passwordRulesMet,
  strongPasswordValidator,
} from '../../../shared/validators/password.validator';

const EMAIL_REGEX = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

@Component({
  selector: 'app-register',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, LoadingSpinnerComponent],
  templateUrl: './register.component.html',
  styleUrl: './register.component.scss',
})
export class RegisterComponent {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  readonly loading = signal(false);
  readonly passwordVisible = signal(false);
  readonly confirmPasswordVisible = signal(false);
  readonly registered = signal(false);
  readonly registeredEmail = signal('');

  readonly form: FormGroup = this.fb.group(
    {
      name: [
        '',
        [
          Validators.required,
          Validators.minLength(2),
          Validators.maxLength(80),
          nameCharactersValidator,
        ],
      ],
      email: ['', [Validators.required, Validators.pattern(EMAIL_REGEX)]],
      password: ['', [Validators.required, strongPasswordValidator]],
      confirmPassword: ['', [Validators.required, matchFieldValidator('password')]],
      acceptTerms: [false, [Validators.requiredTrue]],
    },
    { validators: [matchFieldValidator('password')] },
  );

  readonly passwordRules = signal<PasswordRules>({
    minLength: false,
    hasUpper: false,
    hasLower: false,
    hasNumber: false,
  });

  readonly passwordStrengthLabel = computed(() => {
    const rules = this.passwordRules();
    const score = Object.values(rules).filter(Boolean).length;
    if (score <= 1) return { label: 'Weak', level: 'weak' as const };
    if (score <= 3) return { label: 'Medium', level: 'medium' as const };
    return { label: 'Strong', level: 'strong' as const };
  });

  readonly passwordStrengthBars = computed(() => {
    const rules = this.passwordRules();
    const score = Object.values(rules).filter(Boolean).length;
    return [1, 2, 3, 4].map((i) => i <= score);
  });

  constructor() {
    this.form.get('password')?.valueChanges.subscribe((value: string) => {
      this.passwordRules.set(evaluatePassword(value ?? ''));
    });
  }

  isRuleMet(rule: keyof PasswordRules): boolean {
    return this.passwordRules()[rule];
  }

  allRulesMet(): boolean {
    return passwordRulesMet(this.passwordRules());
  }

  togglePassword(): void {
    this.passwordVisible.update((v) => !v);
  }

  toggleConfirmPassword(): void {
    this.confirmPasswordVisible.update((v) => !v);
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
      this.toast.warning('Please fix the highlighted fields');
      return;
    }

    this.loading.set(true);
    const { name, email, password, confirmPassword } = this.form.value as {
      name: string;
      email: string;
      password: string;
      confirmPassword: string;
    };

    this.auth
      .register({ name, email, password, confirmPassword }, true)
      .subscribe({
        next: () => {
          this.loading.set(false);
          this.registeredEmail.set(email);
          this.registered.set(true);
          this.toast.success('Account created. Please check your email.');
        },
        error: (err: { message?: string }) => {
          this.loading.set(false);
          this.toast.error(err.message ?? 'Registration failed');
        },
      });
  }
}

const nameCharactersValidator = (control: AbstractControl): ValidationErrors | null => {
  const value = (control.value ?? '') as string;
  if (!value) return null;
  return /^[\p{L}'\- .]+$/u.test(value) ? null : { invalidCharacters: true };
};
