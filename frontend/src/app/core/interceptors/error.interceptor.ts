import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, switchMap, throwError } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { ToastService } from '../services/toast.service';
import type { ApiError } from '../models/api-error.model';

const SKIP_REFRESH_PATHS = ['/api/auth/login', '/api/auth/register', '/api/auth/refresh'];

export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const toast = inject(ToastService);

  return next(req).pipe(
    catchError((err: HttpErrorResponse) => {
      const shouldSkip = SKIP_REFRESH_PATHS.some((p) => req.url.endsWith(p));

      // Login/register/refresh failures — don't interfere, let the component handle it
      if (err.status === 401 && shouldSkip) {
        return throwError(() => ({
          status: err.status,
          message: extractMessage(err),
        } as ApiError));
      }

      // 401 on protected routes — try refresh, then force logout
      if (err.status === 401) {
        return auth.refreshTokens().pipe(
          switchMap((newTokens) => {
            const cloned = req.clone({
              setHeaders: { Authorization: `Bearer ${newTokens.accessToken}` },
            });
            return next(cloned);
          }),
          catchError((refreshErr) => {
            auth.clearSession();
            router.navigate(['/login']);
            toast.error('Your session has expired. Please sign in again.');
            return throwError(() => refreshErr);
          }),
        );
      }

      // 403 — email not verified
      if (err.status === 403 && !req.url.includes('/verify-email')) {
        const message = extractMessage(err);
        if (message.toLowerCase().includes('verify your email')) {
          router.navigate(['/unverified-email']);
        }
      }

      // 429 — account locked / rate limited
      if (err.status === 429) {
        toast.error(extractMessage(err), 'Account locked');
      }

      return throwError(() => ({
        status: err.status,
        message: extractMessage(err),
      } as ApiError));
    }),
  );
};

const extractMessage = (err: HttpErrorResponse): string => {
  const body = err.error as { message?: string; data?: { message?: string } } | null;
  if (body?.message) return body.message;
  if (err.status === 0) return 'Unable to reach the server. Please check your connection.';
  if (err.status >= 500) return 'Something went wrong on our end. Please try again.';
  return err.message || 'Request failed';
};
