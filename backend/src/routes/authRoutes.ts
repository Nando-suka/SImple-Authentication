import { Router } from 'express';
import * as authController from '../controllers/authController';
import { requireAuth } from '../middleware/auth';
import { authLimiter, generalLimiter } from '../middleware/rateLimiter';
import { getCsrfToken, validateCsrf } from '../middleware/csrf';

const router = Router();

// CSRF token endpoint — must be accessible without auth
router.get('/csrf-token', getCsrfToken);

// Public endpoints — CSRF validation skipped (no browser state to protect yet)
router.post('/register', authLimiter, authController.register);
router.post('/login', authLimiter, authController.login);
router.post('/refresh', authLimiter, authController.refresh);
router.post('/forgot-password', authLimiter, authController.forgotPassword);
router.post('/reset-password', authLimiter, authController.resetPassword);
router.post('/verify-email', authController.verifyEmail);
router.post('/resend-verification', generalLimiter, authController.resendVerification);

// State-changing authenticated endpoints — CSRF enforced
router.post('/logout', requireAuth, validateCsrf, authController.logout);
router.get('/me', requireAuth, authController.me);

export default router;
