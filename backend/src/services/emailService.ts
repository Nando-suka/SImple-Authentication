import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import { env } from '../config/env';
import { logger } from '../utils/logger';

const isConfigured = (): boolean => {
  return env.email.user !== '' && env.email.pass !== '';
};

let _transport: Transporter | null = null;

const getTransport = (): Transporter | null => {
  if (_transport) return _transport;
  if (!isConfigured()) return null;

  _transport = nodemailer.createTransport({
    host: env.email.host,
    port: env.email.port,
    secure: env.email.secure,
    auth: {
      user: env.email.user,
      pass: env.email.pass,
    },
  });

  logger.info('email', 'SMTP transport created', { host: env.email.host, port: env.email.port });
  return _transport;
};

const escapeHtml = (str: string): string =>
  str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const sendVerificationEmail = async (
  to: string,
  token: string,
  userName: string,
): Promise<void> => {
  const verifyUrl = `${env.appUrl}/verify-email?token=${encodeURIComponent(token)}`;
  const safeName = escapeHtml(userName);

  const htmlBody = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #f8fafc; margin: 0; padding: 40px 20px; }
        .container { max-width: 500px; margin: 0 auto; background: #fff; border-radius: 12px; box-shadow: 0 4px 12px rgba(0,0,0,0.08); padding: 32px; }
        h1 { font-size: 22px; margin: 0 0 8px; color: #0f172a; }
        p { color: #64748b; line-height: 1.6; margin: 0 0 16px; }
        .btn { display: inline-block; padding: 12px 28px; background: #4f46e5; color: #fff; text-decoration: none; border-radius: 8px; font-weight: 600; margin: 8px 0 16px; }
        .footer { font-size: 12px; color: #94a3b8; margin-top: 24px; border-top: 1px solid #e2e8f0; padding-top: 16px; }
        .link { word-break: break-all; color: #4f46e5; }
      </style>
    </head>
    <body>
      <div class="container">
        <h1>Verify your email</h1>
        <p>Hi ${safeName},</p>
        <p>Thanks for signing up for SimpleAuth. Please verify your email address by clicking the button below:</p>
        <a href="${verifyUrl}" class="btn">Verify Email Address</a>
        <p>Or copy and paste this link into your browser:</p>
        <p class="link">${verifyUrl}</p>
        <p>This link expires in 24 hours.</p>
        <div class="footer">
          <p>If you did not create an account, you can safely ignore this email.</p>
        </div>
      </div>
    </body>
    </html>
  `;

  const textBody = `Hi ${userName},\n\nPlease verify your email by visiting:\n${verifyUrl}\n\nThis link expires in 24 hours.\n`;

  const transport = getTransport();

  if (!transport) {
    logger.info('email', 'SMTP not configured — verification link logged', { to });
    logger.info('email', `Verification link: ${verifyUrl}`);
    return;
  }

  await transport.sendMail({
    from: env.email.from,
    to,
    subject: 'SimpleAuth - Verify your email',
    text: textBody,
    html: htmlBody,
  });

  logger.info('email', 'verification email sent', { to });
};

export const sendPasswordResetEmail = async (
  to: string,
  token: string,
  userName: string,
): Promise<void> => {
  const resetUrl = `${env.appUrl}/reset-password?token=${encodeURIComponent(token)}`;
  const safeName = escapeHtml(userName);

  const htmlBody = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #f8fafc; margin: 0; padding: 40px 20px; }
        .container { max-width: 500px; margin: 0 auto; background: #fff; border-radius: 12px; box-shadow: 0 4px 12px rgba(0,0,0,0.08); padding: 32px; }
        h1 { font-size: 22px; margin: 0 0 8px; color: #0f172a; }
        p { color: #64748b; line-height: 1.6; margin: 0 0 16px; }
        .btn { display: inline-block; padding: 12px 28px; background: #dc2626; color: #fff; text-decoration: none; border-radius: 8px; font-weight: 600; margin: 8px 0 16px; }
        .footer { font-size: 12px; color: #94a3b8; margin-top: 24px; border-top: 1px solid #e2e8f0; padding-top: 16px; }
        .link { word-break: break-all; color: #4f46e5; }
      </style>
    </head>
    <body>
      <div class="container">
        <h1>Reset your password</h1>
        <p>Hi ${safeName},</p>
        <p>We received a request to reset your password. Click the button below to proceed:</p>
        <a href="${resetUrl}" class="btn">Reset Password</a>
        <p>Or copy and paste this link into your browser:</p>
        <p class="link">${resetUrl}</p>
        <p>This link expires in 1 hour.</p>
        <div class="footer">
          <p>If you did not request a password reset, you can safely ignore this email.</p>
        </div>
      </div>
    </body>
    </html>
  `;

  const textBody = `Hi ${userName},\n\nReset your password by visiting:\n${resetUrl}\n\nThis link expires in 1 hour.\n`;

  const transport = getTransport();

  if (!transport) {
    logger.info('email', 'SMTP not configured — password reset link logged', { to });
    logger.info('email', `Password reset link: ${resetUrl}`);
    return;
  }

  await transport.sendMail({
    from: env.email.from,
    to,
    subject: 'SimpleAuth - Reset your password',
    text: textBody,
    html: htmlBody,
  });

  logger.info('email', 'password reset email sent', { to });
};
