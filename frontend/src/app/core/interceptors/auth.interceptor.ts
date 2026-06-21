import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { StorageService } from '../services/storage.service';
import { AuthService } from '../services/auth.service';

const STATE_CHANGING_METHODS = ['POST', 'PUT', 'PATCH', 'DELETE'];

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const storage = inject(StorageService);
  const auth = inject(AuthService);
  const tokens = storage.getTokens();

  const isApiRequest =
    req.url.startsWith('/api') || /^https?:\/\/[^/]+\/api/.test(req.url);

  if (!isApiRequest) {
    return next(req);
  }

  const headers: Record<string, string> = {};

  // Attach Bearer token if available
  if (tokens?.accessToken) {
    headers['Authorization'] = `Bearer ${tokens.accessToken}`;
  }

  // Attach CSRF token for state-changing requests
  if (STATE_CHANGING_METHODS.includes(req.method)) {
    const csrfToken = auth.getCsrfToken();
    if (csrfToken) {
      headers['x-csrf-token'] = csrfToken;
    }
  }

  const modifiedReq = Object.keys(headers).length > 0
    ? req.clone({ setHeaders: headers })
    : req;

  return next(modifiedReq);
};
