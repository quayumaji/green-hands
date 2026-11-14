import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { corsOrigins, env, isTest } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { requireAdmin } from './middleware/auth.js';
import { restaurantRouter } from './routes/public/restaurant.js';
import { menuRouter } from './routes/public/menu.js';
import { ordersRouter } from './routes/public/orders.js';
import { contactRouter } from './routes/public/contact.js';
import { galleryRouter } from './routes/public/gallery.js';
import { webhooksRouter } from './routes/webhooks.js';
import { devRouter } from './routes/dev.js';
import { adminAuthRouter } from './routes/admin/auth.js';
import { adminOrdersRouter } from './routes/admin/orders.js';
import { adminMenuRouter } from './routes/admin/menu.js';
import { adminContactRouter } from './routes/admin/contact.js';
import { adminGalleryRouter } from './routes/admin/gallery.js';
import { adminStatsRouter } from './routes/admin/stats.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(
    cors({
      origin: (origin, cb) => {
        // Listed origins (the Next.js site) and the API's own origin get CORS headers.
        // Anything else is still served but without CORS headers, so browsers block
        // cross-site reads. Never throw here: webhooks, curl and same-origin form posts
        // (which Chrome sends with "Origin: null" under Helmet's referrer policy) must work.
        const allowed = !origin || corsOrigins.includes(origin) || origin === new URL(env.API_URL).origin;
        cb(null, allowed);
      },
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Order-Token'],
    }),
  );

  if (!isTest) {
    app.use((req, res, next) => {
      const started = Date.now();
      res.on('finish', () => console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - started}ms`));
      next();
    });
  }

  // Webhooks need the raw body for signature verification: mount before the JSON parser.
  app.use('/api/webhooks', webhooksRouter);

  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: false }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'green-hands-api', env: env.NODE_ENV, time: new Date().toISOString() });
  });

  const writeLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: isTest ? 1000 : 30, standardHeaders: true, legacyHeaders: false });
  const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: isTest ? 1000 : 10, standardHeaders: true, legacyHeaders: false });

  // Public catalogue reads are safe to cache briefly at the edge/CDN and in the Next.js data cache.
  const publicCache = (seconds: number) => (req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (req.method === 'GET' && !req.path.startsWith('/pickup-slots')) res.set('Cache-Control', `public, max-age=${seconds}, stale-while-revalidate=${seconds * 5}`);
    else res.set('Cache-Control', 'no-store');
    next();
  };
  app.use('/api/restaurant', publicCache(60), restaurantRouter);
  app.use('/api/menu', publicCache(60), menuRouter);
  app.use('/api/orders', writeLimiter, ordersRouter);
  app.use('/api/contact', writeLimiter, contactRouter);
  app.use('/api/gallery', publicCache(300), galleryRouter);

  if (env.PAYMENTS_PROVIDER === 'mock') app.use('/api/dev', devRouter);

  // Only password attempts are rate-limited; /me is called on every dashboard page load.
  app.use('/api/admin/auth/login', loginLimiter);
  app.use('/api/admin/auth', adminAuthRouter);
  app.use('/api/admin/orders', requireAdmin, adminOrdersRouter);
  app.use('/api/admin/menu', requireAdmin, adminMenuRouter);
  app.use('/api/admin/contact-messages', requireAdmin, adminContactRouter);
  app.use('/api/admin/gallery', requireAdmin, adminGalleryRouter);
  app.use('/api/admin/stats', requireAdmin, adminStatsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
