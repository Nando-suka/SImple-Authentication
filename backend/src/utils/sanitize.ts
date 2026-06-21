import xss from 'xss';

export const sanitizeString = (value: unknown): string => {
  if (typeof value !== 'string') return '';
  return xss(value.trim());
};

export const sanitizeEmail = (value: unknown): string => {
  return sanitizeString(value).toLowerCase();
};

export const sanitizePayload = <T extends Record<string, unknown>>(payload: T): T => {
  const result: Record<string, unknown> = {};
  for (const key of Object.keys(payload)) {
    const value = payload[key];
    if (typeof value === 'string') {
      result[key] = xss(value.trim());
    } else {
      result[key] = value;
    }
  }
  return result as T;
};

export const PASSWORD_RULE_MESSAGE =
  'Password must be at least 8 characters and include uppercase, lowercase, and a number';

export const isStrongPassword = (password: string): boolean => {
  if (password.length < 8) return false;
  return /[A-Z]/.test(password) && /[a-z]/.test(password) && /[0-9]/.test(password);
};
