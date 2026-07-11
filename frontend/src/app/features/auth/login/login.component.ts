import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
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
import { StorageService } from '../../../core/services/storage.service';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';

@Component({
  selector: 'app-login',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, LoadingSpinnerComponent],
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss',
})
export class LoginComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(ToastService);
  private readonly storage = inject(StorageService);

  readonly loading = signal(false);
  readonly passwordVisible = signal(false);
  readonly lockedOut = signal(false);
  readonly lockoutMessage = signal('');
  readonly form: FormGroup = this.fb.group({
    identifier: ['', [Validators.required, Validators.minLength(3)]],
    password: ['', [Validators.required, Validators.minLength(8)]],
    remember: [false],
  });

  returnUrl = '/dashboard';

  ngOnInit(): void {
    if (this.storage.isRemembered()) {
      this.form.patchValue({ remember: true });
    }
    this.returnUrl = this.route.snapshot.queryParamMap.get('returnUrl') ?? '/dashboard';
  }

  togglePassword(): void {
    this.passwordVisible.update((v) => !v);
  }

  hasError(controlName: string, errorKey: string): boolean {
    const ctrl = this.form.get(controlName);
    return !!ctrl && ctrl.touched && ctrl.hasError(errorKey);
  }

  isInvalid(controlName: string): boolean {
    const ctrl = this.form.get(controlName);
    return !!ctrl && ctrl.invalid && (ctrl.touched || ctrl.dirty);
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.lockedOut.set(false);
    this.loading.set(true);
    const { identifier, password, remember } = this.form.value as {
      identifier: string;
      password: string;
      remember: boolean;
    };

    this.auth.login({ identifier, password }, remember).subscribe({
      next: () => {
        this.loading.set(false);
        this.toast.success('Welcome back!');
        void this.router.navigateByUrl(this.returnUrl);
      },
      error: (err: { status?: number; message?: string }) => {
        this.loading.set(false);

        // 403 — email not verified
        if (err.status === 403 && err.message?.toLowerCase().includes('verify your email')) {
          this.toast.warning('Please verify your email before signing in.');
          void this.router.navigateByUrl('/unverified-email');
          return;
        }

        // 429 — account locked
        if (err.status === 429) {
          this.lockedOut.set(true);
          this.lockoutMessage.set(err.message ?? 'Account is locked. Please try again later.');
          return;
        }

        this.toast.error(err.message ?? 'Login failed');
      },
    });
  }
}
