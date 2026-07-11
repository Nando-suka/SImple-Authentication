import { Injectable, OnDestroy, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { EMPTY, Observable, catchError, map, shareReplay, tap, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { StorageService } from './storage.service';
import {
  AuthTokens,
  ForgotPasswordPayload,
  LoginPayload,
  RegisterPayload,
  StoredTokens,
  User,
} from '../models/auth.model';
import { ApiEnvelope } from '../models/auth.model';

type AuthResponse = { user: User; tokens: AuthTokens };
type RefreshResponse = { tokens: AuthTokens };
type MeResponse = { user: User };
type CsrfResponse = { csrfToken: string };

@Injectable({ providedIn: 'root' })
export class AuthService implements OnDestroy {
  private readonly apiUrl = environment.apiBaseUrl;
  private readonly userSignal = signal<User | null>(null);
  private refreshInFlight: Observable<StoredTokens> | null = null;
  private csrfToken = '';
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;

  readonly user = this.userSignal.asReadonly();

  constructor(private http: HttpClient, private storage: StorageService) {}

  ngOnDestroy(): void {
    this.clearRefreshTimer();
  }

  fetchCsrfToken(): Observable<string> {
    return this.http
      .get<ApiEnvelope<CsrfResponse>>(`${this.apiUrl}/auth/csrf-token`, {
        withCredentials: true,
      })
      .pipe(
        map((res) => {
          if (res.status === 'success' && res.data) {
            this.csrfToken = res.data.csrfToken;
            return this.csrfToken;
          }
          return '';
        }),
      );
  }

  getCsrfToken(): string {
    return this.csrfToken;
  }

  register(payload: RegisterPayload, remember = false): Observable<StoredTokens> {
    return this.http
      .post<ApiEnvelope<AuthResponse>>(`${this.apiUrl}/auth/register`, payload, {
        withCredentials: true,
      })
      .pipe(
        map((res) => this.unwrap(res)),
        tap(({ user, tokens }) => this.persist(user, tokens, remember)),
        map(({ tokens }) => this.toStored(tokens, remember)),
      );
  }

  login(payload: LoginPayload, remember = false): Observable<StoredTokens> {
    return this.http
      .post<ApiEnvelope<AuthResponse>>(`${this.apiUrl}/auth/login`, payload, {
        withCredentials: true,
      })
      .pipe(
        map((res) => this.unwrap(res)),
        tap(({ user, tokens }) => this.persist(user, tokens, remember)),
        map(({ tokens }) => this.toStored(tokens, remember)),
      );
  }

  logout(): Observable<void> {
    return this.http
      .post<ApiEnvelope<Record<string, never>>>(`${this.apiUrl}/auth/logout`, {}, {
        withCredentials: true,
        headers: { 'x-csrf-token': this.csrfToken },
      })
      .pipe(
        tap(() => this.clearSession()),
        catchError(() => {
          this.clearSession();
          return EMPTY;
        }),
        map(() => undefined),
      );
  }

  fetchCurrentUser(): Observable<User> {
    return this.http
      .get<ApiEnvelope<MeResponse>>(`${this.apiUrl}/auth/me`, {
        withCredentials: true,
      })
      .pipe(
        map((res) => this.unwrap(res).user),
        tap((user) => this.userSignal.set(user)),
      );
  }

  refreshTokens(): Observable<StoredTokens> {
    if (this.refreshInFlight) return this.refreshInFlight;

    const existing = this.storage.getTokens();
    if (!existing) {
      return throwError(() => new Error('No refresh token available'));
    }

    this.refreshInFlight = this.http
      .post<ApiEnvelope<RefreshResponse>>(`${this.apiUrl}/auth/refresh`, {
        refreshToken: existing.refreshToken,
      }, { withCredentials: true })
      .pipe(
        map((res) => this.unwrap(res).tokens),
        tap((tokens) => {
          const remember = existing.remember;
          this.storage.saveTokens(this.toStored(tokens, remember));
          this.scheduleRefresh(tokens.expiresIn);
        }),
        tap({
          next: () => (this.refreshInFlight = null),
          error: () => (this.refreshInFlight = null),
        }),
        map((tokens) => this.toStored(tokens, existing.remember)),
        shareReplay(1),
      );

    return this.refreshInFlight;
  }

  forgotPassword(payload: ForgotPasswordPayload): Observable<void> {
    return this.http
      .post<ApiEnvelope<Record<string, never>>>(`${this.apiUrl}/auth/forgot-password`, payload, {
        withCredentials: true,
      })
      .pipe(map(() => undefined));
  }

  resetPassword(token: string, newPassword: string, confirmPassword: string): Observable<void> {
    return this.http
      .post<ApiEnvelope<Record<string, never>>>(`${this.apiUrl}/auth/reset-password`, {
        token,
        newPassword,
        confirmPassword,
      }, { withCredentials: true })
      .pipe(map(() => undefined));
  }

  verifyEmail(token: string): Observable<void> {
    return this.http
      .post<ApiEnvelope<Record<string, never>>>(`${this.apiUrl}/auth/verify-email`, { token }, {
        withCredentials: true,
      })
      .pipe(map(() => undefined));
  }

  resendVerification(email: string): Observable<void> {
    return this.http
      .post<ApiEnvelope<Record<string, never>>>(`${this.apiUrl}/auth/resend-verification`, { email }, {
        withCredentials: true,
      })
      .pipe(map(() => undefined));
  }

  hasValidAccessToken(): boolean {
    const tokens = this.storage.getTokens();
    if (!tokens) return false;
    const expiresAt = tokens.issuedAt + tokens.expiresIn * 1000;
    return Date.now() < expiresAt - 10_000; // 10s clock-skew buffer
  }

  getTokenExpiryDate(): Date | null {
    const tokens = this.storage.getTokens();
    if (!tokens) return null;
    return new Date(tokens.issuedAt + tokens.expiresIn * 1000);
  }

  getSessionType(): 'remembered' | 'temporary' | null {
    const tokens = this.storage.getTokens();
    if (!tokens) return null;
    return tokens.remember ? 'remembered' : 'temporary';
  }

  getSessionRemainingSeconds(): number | null {
    const expiry = this.getTokenExpiryDate();
    if (!expiry) return null;
    return Math.max(Math.floor((expiry.getTime() - Date.now()) / 1000), 0);
  }

  setUserFromCache(user: User | null): void {
    this.userSignal.set(user);
  }

  startRefreshTimerFromCache(): void {
    const tokens = this.storage.getTokens();
    if (tokens && this.hasValidAccessToken()) {
      const elapsedSec = (Date.now() - tokens.issuedAt) / 1000;
      const remainingSec = Math.max(tokens.expiresIn - elapsedSec, 0);
      if (remainingSec > 0) {
        this.scheduleRefresh(remainingSec);
      }
    }
  }

  clearSession(): void {
    this.clearRefreshTimer();
    this.storage.clearTokens();
    this.userSignal.set(null);
    this.csrfToken = '';
  }

  private persist(user: User, tokens: AuthTokens, remember: boolean): void {
    this.userSignal.set(user);
    this.storage.saveTokens(this.toStored(tokens, remember));
    this.scheduleRefresh(tokens.expiresIn);
  }

  private scheduleRefresh(expiresIn: number): void {
    this.clearRefreshTimer();
    const refreshInMs = Math.min(
      (expiresIn * 0.8) * 1000,
      Math.max((expiresIn - 60) * 1000, 0),
    );

    this.refreshTimer = setTimeout(() => {
      const tokens = this.storage.getTokens();
      if (!tokens) return;

      this.refreshTokens().subscribe({
        error: () => {},
      });
    }, refreshInMs);
  }

  private clearRefreshTimer(): void {
    if (this.refreshTimer !== null) {
      clearTimeout(this.refreshTimer);
      this.refreshTimer = null;
    }
  }

  private toStored(tokens: AuthTokens, remember: boolean): StoredTokens {
    return {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresIn: tokens.expiresIn,
      issuedAt: Date.now(),
      remember,
    };
  }

  private unwrap<T>(res: ApiEnvelope<T>): T {
    if (res.status === 'error' || res.data === null) {
      throw new Error(res.message || 'Request failed');
    }
    return res.data;
  }
}
