import 'dotenv/config';
import { z } from 'zod';

const bool = z
  .string()
  .optional()
  .transform((v) => v === 'true' || v === '1');

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    CORS_ORIGINS: z.string().default('http://localhost:3000'),
    FRONTEND_URL: z.string().url().default('http://localhost:3000'),
    API_URL: z.string().url().default('http://localhost:4000'),

    MONGODB_URI: z.string().min(1).default('mongodb://127.0.0.1:27017/green_hands'),

    JWT_SECRET: z.string().min(8),
    JWT_EXPIRES_IN: z.string().default('12h'),
    ADMIN_EMAIL: z.string().email().optional(),
    ADMIN_PASSWORD: z.string().min(6).optional(),

    PAYMENTS_PROVIDER: z.enum(['clover', 'stripe', 'mock']).default('mock'),
    CLOVER_ENVIRONMENT: z.enum(['sandbox', 'production']).default('sandbox'),
    CLOVER_MERCHANT_ID: z.string().optional(),
    CLOVER_PRIVATE_TOKEN: z.string().optional(),
    CLOVER_WEBHOOK_SECRET: z.string().optional(),
    /** Override the Clover API host (normally derived from CLOVER_ENVIRONMENT). */
    CLOVER_API_BASE: z.string().url().optional(),
    STRIPE_SECRET_KEY: z.string().optional(),
    STRIPE_WEBHOOK_SECRET: z.string().optional(),
    TAX_RATE: z.coerce.number().min(0).max(1).default(0.06),
    CURRENCY: z.string().length(3).default('usd'),

    TIMEZONE: z.string().default('America/New_York'),
    PICKUP_LEAD_MINUTES: z.coerce.number().int().min(0).default(20),
    PICKUP_SLOT_MINUTES: z.coerce.number().int().min(5).default(15),
    PICKUP_MAX_DAYS_AHEAD: z.coerce.number().int().min(0).default(7),
    PICKUP_LAST_SLOT_BEFORE_CLOSE_MINUTES: z.coerce.number().int().min(0).default(15),

    EMAIL_TRANSPORT: z.enum(['console', 'smtp']).default('console'),
    SMTP_HOST: z.string().optional(),
    SMTP_PORT: z.coerce.number().int().optional(),
    SMTP_SECURE: bool,
    SMTP_USER: z.string().optional(),
    SMTP_PASS: z.string().optional(),
    EMAIL_FROM: z.string().default('Green Hands African Restaurant <no-reply@localhost>'),
    RESTAURANT_NOTIFY_EMAIL: z.string().email().default('greenhandsrestaurant@yahoo.com'),
  })
  .superRefine((env, ctx) => {
    if (env.PAYMENTS_PROVIDER === 'stripe') {
      if (!env.STRIPE_SECRET_KEY) ctx.addIssue({ code: 'custom', path: ['STRIPE_SECRET_KEY'], message: 'required when PAYMENTS_PROVIDER=stripe' });
      if (!env.STRIPE_WEBHOOK_SECRET) ctx.addIssue({ code: 'custom', path: ['STRIPE_WEBHOOK_SECRET'], message: 'required when PAYMENTS_PROVIDER=stripe' });
    }
    if (env.PAYMENTS_PROVIDER === 'clover') {
      for (const key of ['CLOVER_MERCHANT_ID', 'CLOVER_PRIVATE_TOKEN', 'CLOVER_WEBHOOK_SECRET'] as const) {
        if (!env[key]) ctx.addIssue({ code: 'custom', path: [key], message: 'required when PAYMENTS_PROVIDER=clover' });
      }
    }
    if (env.NODE_ENV === 'production' && env.PAYMENTS_PROVIDER === 'mock') {
      ctx.addIssue({ code: 'custom', path: ['PAYMENTS_PROVIDER'], message: 'mock payments are not allowed in production' });
    }
    if (env.EMAIL_TRANSPORT === 'smtp' && !env.SMTP_HOST) {
      ctx.addIssue({ code: 'custom', path: ['SMTP_HOST'], message: 'required when EMAIL_TRANSPORT=smtp' });
    }
  });

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:');
  for (const issue of parsed.error.issues) console.error(`  ${issue.path.join('.')}: ${issue.message}`);
  process.exit(1);
}

export const env = parsed.data;
export const corsOrigins = env.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean);
export const isProd = env.NODE_ENV === 'production';
export const isTest = env.NODE_ENV === 'test';
