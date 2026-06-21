import { Injectable, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, map, of, tap, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { StorageService } from './storage.service';
import {
  AuthTokens,
  ForgotPasswordPayload,
  LoginPayload,
  RegisterPayload,
  StoredTokens,
  User,
  VerifyEmailPayload,
  ResendVerificationPayload,
} from '../models/auth.model';
import { ApiEnvelope } from '../models/auth.model';

type AuthResponse = { user: User; tokens: AuthTokens };
type RefreshResponse = { tokens: AuthTokens };
type MeResponse = { user: User };
type CsrfResponse = { csrfToken: string };

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly apiUrl = environment.apiBaseUrl;
  private readonly userSignal = signal<User | null>(null);
  private refreshInFlight: Observable<StoredTokens> | null = null;
  private csrfToken = '';

  readonly user = this.userSignal.asReadonly();

  constructor(private http: HttpClient, private storage: StorageService) {}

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
      .post<ApiEnvelope<AuthResponse>>(`${this.apiUrl}/auth/register`, payload)
      .pipe(
        map((res) => this.unwrap(res)),
        tap(({ user, tokens }) => this.persist(user, tokens, remember)),
        map(({ tokens }) => this.toStored(tokens, remember)),
      );
  }

  login(payload: LoginPayload, remember = false): Observable<StoredTokens> {
    return this.http
      .post<ApiEnvelope<AuthResponse>>(`${this.apiUrl}/auth/login`, payload)
      .pipe(
        map((res) => this.unwrap(res)),
        tap(({ user, tokens }) => this.persist(user, tokens, remember)),
        map(({ tokens }) => this.toStored(tokens, remember)),
      );
  }

  logout(): Observable<void> {
    return this.http
      .post<ApiEnvelope<null>>(`${this.apiUrl}/auth/logout`, {}, {
        withCredentials: true,
        headers: { 'x-csrf-token': this.csrfToken },
      })
      .pipe(
        map((res) => this.unwrap(res)),
        tap(() => this.clearSession()),
        catchError(() => {
          this.clearSession();
          return of(void 0);
        }),
      );
  }

  fetchCurrentUser(): Observable<User> {
    return this.http
      .get<ApiEnvelope<MeResponse>>(`${this.apiUrl}/auth/me`)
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
      })
      .pipe(
        map((res) => this.unwrap(res).tokens),
        tap((tokens) => {
          const remember = existing.remember;
          this.storage.saveTokens(this.toStored(tokens, remember));
        }),
        tap({
          next: () => (this.refreshInFlight = null),
          error: () => (this.refreshInFlight = null),
        }),
        map((tokens) => this.toStored(tokens, existing.remember)),
      );

    return this.refreshInFlight;
  }

  forgotPassword(payload: ForgotPasswordPayload): Observable<void> {
    return this.http
      .post<ApiEnvelope<null>>(`${this.apiUrl}/auth/forgot-password`, payload)
      .pipe(map((res) => this.unwrap(res)), map(() => void 0));
  }

  verifyEmail(token: string): Observable<void> {
    return this.http
      .post<ApiEnvelope<null>>(`${this.apiUrl}/auth/verify-email`, { token })
      .pipe(map((res) => this.unwrap(res)), map(() => void 0));
  }

  resendVerification(email: string): Observable<void> {
    return this.http
      .post<ApiEnvelope<null>>(`${this.apiUrl}/auth/resend-verification`, { email })
      .pipe(map((res) => this.unwrap(res)), map(() => void 0));
  }

  hasValidAccessToken(): boolean {
    const tokens = this.storage.getTokens();
    if (!tokens) return false;
    const expiresAt = tokens.issuedAt + tokens.expiresIn * 1000;
    return Date.now() < expiresAt;
  }

  setUserFromCache(user: User | null): void {
    this.userSignal.set(user);
  }

  clearSession(): void {
    this.storage.clearTokens();
    this.userSignal.set(null);
    this.csrfToken = '';
  }

  private persist(user: User, tokens: AuthTokens, remember: boolean): void {
    this.userSignal.set(user);
    this.storage.saveTokens(this.toStored(tokens, remember));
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
