import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { unauthorized, forbidden } from '../lib/errors.js';
import { AdminUser } from '../models/AdminUser.js';

export interface AdminClaims {
  sub: string;
  email: string;
  role: 'owner' | 'staff';
}

declare module 'express-serve-static-core' {
  interface Request {
    admin?: AdminClaims;
  }
}

export function signAdminToken(claims: AdminClaims): string {
  return jwt.sign({ email: claims.email, role: claims.role }, env.JWT_SECRET, {
    subject: claims.sub,
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

export async function requireAdmin(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization ?? '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) throw unauthorized('Missing bearer token');

  let payload: jwt.JwtPayload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET) as jwt.JwtPayload;
  } catch {
    throw unauthorized('Invalid or expired token');
  }
  if (!payload.sub) throw unauthorized('Invalid token');

  const user = await AdminUser.findById(payload.sub).lean();
  if (!user || !user.isActive) throw forbidden('Account is disabled');

  req.admin = { sub: String(user._id), email: user.email, role: user.role };
  next();
}

export function requireOwner(req: Request, _res: Response, next: NextFunction): void {
  if (req.admin?.role !== 'owner') throw forbidden('Owner role required');
  next();
}
