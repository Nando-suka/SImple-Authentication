export type ApiEnvelope<T> = {
  status: 'success' | 'error';
  message: string;
  data: T | null;
};

export type User = {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  createdAt: string;
};

export type AuthTokens = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
};

export type StoredTokens = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  issuedAt: number;
  remember: boolean;
};

export type LoginPayload = {
  identifier: string;
  password: string;
};

export type RegisterPayload = {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
};

export type ForgotPasswordPayload = {
  email: string;
};

export type VerifyEmailPayload = {
  token: string;
};

export type ResendVerificationPayload = {
  email: string;
};
