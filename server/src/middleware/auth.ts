import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { ApiError } from '../lib.js';

export type AuthPayload = { id: number; email: string; role: string };
declare global {
  namespace Express {
    interface Request { auth?: AuthPayload }
  }
}

export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET environment variable is required in production.');
  }
  console.warn('[foliohaus] JWT_SECRET not set — using ephemeral local-dev fallback. Set JWT_SECRET before deploying.');
  return 'foliohaus-local-dev-secret-change-me';
}

export function signToken(payload: AuthPayload): string {
  return jwt.sign(payload, getJwtSecret(), { expiresIn: '7d' });
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    next(new ApiError(401, 'UNAUTHORIZED', 'Authentication required.'));
    return;
  }
  try {
    const decoded = jwt.verify(header.slice(7), getJwtSecret()) as AuthPayload;
    req.auth = { id: decoded.id, email: decoded.email, role: decoded.role };
    next();
  } catch {
    next(new ApiError(401, 'UNAUTHORIZED', 'Invalid or expired token.'));
  }
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth) {
    next(new ApiError(401, 'UNAUTHORIZED', 'Authentication required.'));
    return;
  }
  if (req.auth.role !== 'admin') {
    next(new ApiError(403, 'FORBIDDEN', 'Admin access required.'));
    return;
  }
  next();
}

export function optionalAuth(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) {
    try {
      const decoded = jwt.verify(header.slice(7), getJwtSecret()) as AuthPayload;
      req.auth = { id: decoded.id, email: decoded.email, role: decoded.role };
    } catch { /* treat as guest */ }
  }
  next();
}
