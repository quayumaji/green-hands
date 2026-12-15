import { Router } from 'express';
import { z } from 'zod';
import { parse } from '../../lib/validate.js';
import { ContactMessage } from '../../models/ContactMessage.js';
import { sendMail } from '../../email/mailer.js';
import { contactFormNotification } from '../../email/templates.js';

export const contactRouter = Router();

const contactSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().email().max(200),
  phone: z.string().trim().max(30).default(''),
  subject: z.string().trim().max(150).default(''),
  message: z.string().trim().min(5).max(3000),
  /** Honeypot: bots fill it, humans never see it. Any value => silently accepted and dropped. */
  website: z.string().max(0).optional(),
});

contactRouter.post('/', async (req, res) => {
  const body = { ...req.body };
  if (typeof body.website === 'string' && body.website.length > 0) {
    res.status(201).json({ ok: true });
    return;
  }
  const input = parse(contactSchema, body);
  const saved = await ContactMessage.create({ name: input.name, email: input.email, phone: input.phone, subject: input.subject, message: input.message });
  sendMail(contactFormNotification(input)).catch((err) => console.error('[email] contact notification failed', err));
  res.status(201).json({ ok: true, id: String(saved._id) });
});
