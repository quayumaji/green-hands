import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { parse } from '../../lib/validate.js';
import { unauthorized } from '../../lib/errors.js';
import { AdminUser } from '../../models/AdminUser.js';
import { requireAdmin, signAdminToken } from '../../middleware/auth.js';
import { env } from '../../config/env.js';

export const adminAuthRouter = Router();

const loginSchema = z.object({ email: z.string().trim().email(), password: z.string().min(1) });

adminAuthRouter.post('/login', async (req, res) => {
  const { email, password } = parse(loginSchema, req.body);
  const user = await AdminUser.findOne({ email: email.toLowerCase() });
  const ok = user && user.isActive && (await bcrypt.compare(password, user.passwordHash));
  if (!ok) throw unauthorized('Invalid email or password');

  user.lastLoginAt = new Date();
  await user.save();
  const token = signAdminToken({ sub: String(user._id), email: user.email, role: user.role });
  res.json({ token, expiresIn: env.JWT_EXPIRES_IN, user: { id: String(user._id), email: user.email, name: user.name, role: user.role } });
});

adminAuthRouter.get('/me', requireAdmin, async (req, res) => {
  const user = await AdminUser.findById(req.admin!.sub).lean();
  res.json({ user: { id: String(user!._id), email: user!.email, name: user!.name, role: user!.role } });
});
