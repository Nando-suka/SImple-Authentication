import { Injectable } from '@angular/core';
import { environment } from '../../../environments/environment';
import { StoredTokens } from '../models/auth.model';

@Injectable({ providedIn: 'root' })
export class StorageService {
  private readonly storageKey = environment.tokenStorageKey;

  saveTokens(tokens: StoredTokens): void {
    const payload = JSON.stringify(tokens);
    if (tokens.remember) {
      localStorage.setItem(this.storageKey, payload);
      sessionStorage.removeItem(this.storageKey);
    } else {
      sessionStorage.setItem(this.storageKey, payload);
      localStorage.removeItem(this.storageKey);
    }
  }

  getTokens(): StoredTokens | null {
    const raw = sessionStorage.getItem(this.storageKey) ?? localStorage.getItem(this.storageKey);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as StoredTokens;
    } catch {
      this.clearTokens();
      return null;
    }
  }

  updateAccessToken(accessToken: string, expiresIn: number): void {
    const existing = this.getTokens();
    if (!existing) return;
    this.saveTokens({ ...existing, accessToken, expiresIn, issuedAt: Date.now() });
  }

  clearTokens(): void {
    localStorage.removeItem(this.storageKey);
    sessionStorage.removeItem(this.storageKey);
  }

  isRemembered(): boolean {
    return localStorage.getItem(this.storageKey) !== null;
  }
}
