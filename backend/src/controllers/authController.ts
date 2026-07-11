import { NextFunction, Request, Response } from 'express';
import * as authService from '../services/authService';
import { created, ok } from '../utils/response';
import {
  forgotPasswordSchema,
  loginSchema,
  refreshSchema,
  registerSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from '../validators/authValidators';
import { BadRequestError } from '../utils/errors';

export const register = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const input = registerSchema.parse(req.body);
    const { user, tokens } = await authService.register(input);
    return created(res, 'Registration successful. Please check your email to verify your account.', { user, tokens });
  } catch (err) {
    next(err);
  }
};

export const login = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const input = loginSchema.parse(req.body);
    const { user, tokens } = await authService.login(input);
    return ok(res, 'Login successful', { user, tokens });
  } catch (err) {
    next(err);
  }
};

export const refresh = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { refreshToken } = refreshSchema.parse(req.body);
    const { tokens } = await authService.refresh(refreshToken);
    return ok(res, 'Token refreshed', { tokens });
  } catch (err) {
    next(err);
  }
};

export const logout = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user) {
      throw new BadRequestError('Authentication required');
    }
    await authService.logout(req.user.id);
    return ok(res, 'Logout successful', null);
  } catch (err) {
    next(err);
  }
};

export const me = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user) {
      throw new BadRequestError('Authentication required');
    }
    const user = await authService.me(req.user.id);
    return ok(res, 'Current user', { user });
  } catch (err) {
    next(err);
  }
};

export const forgotPassword = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { email } = forgotPasswordSchema.parse(req.body);
    await authService.forgotPassword(email);
    return ok(
      res,
      'If an account with that email exists, a password reset link has been sent',
      null,
    );
  } catch (err) {
    next(err);
  }
};

export const resetPassword = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { token, newPassword } = resetPasswordSchema.parse(req.body);
    await authService.resetPassword(token, newPassword);
    return ok(res, 'Password reset successful. You can now sign in with your new password.', null);
  } catch (err) {
    next(err);
  }
};

export const verifyEmail = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { token } = verifyEmailSchema.parse(req.body);
    await authService.verifyEmail(token);
    return ok(res, 'Email verified successfully', null);
  } catch (err) {
    next(err);
  }
};

export const resendVerification = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { email } = resendVerificationSchema.parse(req.body);
    await authService.resendVerification(email);
    return ok(
      res,
      'If an unverified account with that email exists, a verification link has been sent',
      null,
    );
  } catch (err) {
    next(err);
  }
};
