import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { Router } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { StorageService } from '../../core/services/storage.service';
import { ToastService } from '../../core/services/toast.service';
import { User } from '../../core/models/auth.model';
import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, DatePipe, LoadingSpinnerComponent],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  readonly loading = signal(true);
  readonly user = this.auth.user;
  private readonly storage = inject(StorageService);
  readonly initials = computed(() => this.computeInitials(this.user()));
  readonly isRemembered = computed(() => this.storage.isRemembered());
  readonly tokenExpiryDate = computed(() => this.auth.getTokenExpiryDate());
  readonly sessionTypeLabel = computed(() =>
    this.isRemembered() ? 'Remember me session' : 'Temporary session',
  );
  readonly tokenExpiryLabel = computed(() => {
    const expiry = this.tokenExpiryDate();
    return expiry ? `Expires ${expiry.toLocaleString()}` : 'Expiry unknown';
  });
  readonly sessionHint = computed(() =>
    this.isRemembered()
      ? 'Your session will persist after closing this browser.'
      : 'Your session ends when this browser tab closes.',
  );
  readonly resendLoading = signal(false);
  readonly resendSuccess = signal(false);

  ngOnInit(): void {
    if (!this.user()) {
      this.auth.fetchCurrentUser().subscribe({
        next: () => this.loading.set(false),
        error: () => {
          this.loading.set(false);
          this.auth.clearSession();
          this.router.navigateByUrl('/login');
        },
      });
    } else {
      this.loading.set(false);
    }
  }

  resendVerification(): void {
    const user = this.user();
    if (!user) {
      this.toast.error('Unable to resend verification email.');
      return;
    }

    this.resendLoading.set(true);
    this.auth.resendVerification(user.email).subscribe({
      next: () => {
        this.resendLoading.set(false);
        this.resendSuccess.set(true);
        this.toast.success('Verification email sent');
      },
      error: (err: { message?: string }) => {
        this.resendLoading.set(false);
        this.toast.error(err.message ?? 'Failed to resend verification email');
      },
    });
  }

  logout(): void {
    this.loading.set(true);
    this.auth.logout().subscribe({
      next: () => {
        this.loading.set(false);
        this.toast.success('Signed out. See you soon!');
        void this.router.navigateByUrl('/login');
      },
      error: () => {
        this.loading.set(false);
        this.toast.error('Could not sign out');
      },
    });
  }

  private computeInitials(user: User | null): string {
    if (!user) return '?';
    const parts = user.name.trim().split(/\s+/);
    if (parts.length === 0) return user.email[0]?.toUpperCase() ?? '?';
    if (parts.length === 1) return parts[0][0]?.toUpperCase() ?? '?';
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
}
