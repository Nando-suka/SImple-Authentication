import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AuthService } from './core/services/auth.service';
import { ToastContainerComponent } from './shared/components/toast/toast.component';

@Component({
  selector: 'app-root',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, ToastContainerComponent],
  template: `
    <router-outlet />
    <app-toast-container />
  `,
  styles: [`:host { display: block; min-height: 100vh; }`],
})
export class AppComponent implements OnInit {
  private readonly auth = inject(AuthService);

  ngOnInit(): void {
    // Fetch CSRF token on app boot (sets cookie + returns token)
    this.auth.fetchCsrfToken().subscribe({ error: () => {} });

    // Hydrate user from token state on app boot if access token is still valid
    if (this.auth.hasValidAccessToken()) {
      this.auth.fetchCurrentUser().subscribe({
        error: () => this.auth.clearSession(),
      });
      this.auth.startRefreshTimerFromCache();
    } else {
      this.auth.setUserFromCache(null);
    }
  }
}
