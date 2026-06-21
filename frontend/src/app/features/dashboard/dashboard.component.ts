import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { Router } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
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
  readonly initials = computed(() => this.computeInitials(this.user()));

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
