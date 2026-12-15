import { Router } from 'express';
import { z } from 'zod';
import { notFound } from '../../lib/errors.js';
import { objectId, paginate, paginationQuery, parse } from '../../lib/validate.js';
import { CONTACT_STATUSES, ContactMessage } from '../../models/ContactMessage.js';

export const adminContactRouter = Router();

const listQuery = paginationQuery.extend({ status: z.enum(CONTACT_STATUSES).optional() });

function serialize(m: { _id: unknown; name: string; email: string; phone: string; subject: string; message: string; status: string; createdAt?: Date }) {
  return { id: String(m._id), name: m.name, email: m.email, phone: m.phone, subject: m.subject, message: m.message, status: m.status, createdAt: m.createdAt?.toISOString() ?? null };
}

adminContactRouter.get('/', async (req, res) => {
  const { page, limit, status } = parse(listQuery, req.query);
  const filter = status ? { status } : {};
  const [total, messages] = await Promise.all([
    ContactMessage.countDocuments(filter),
    ContactMessage.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
  ]);
  res.json(paginate(messages.map(serialize), total, page, limit));
});

adminContactRouter.patch('/:id', async (req, res) => {
  const id = parse(objectId, req.params.id);
  const { status } = parse(z.object({ status: z.enum(CONTACT_STATUSES) }), req.body);
  const updated = await ContactMessage.findByIdAndUpdate(id, { $set: { status } }, { returnDocument: 'after' }).lean();
  if (!updated) throw notFound('Message');
  res.json({ message: serialize(updated) });
});

adminContactRouter.delete('/:id', async (req, res) => {
  const id = parse(objectId, req.params.id);
  const deleted = await ContactMessage.findByIdAndDelete(id);
  if (!deleted) throw notFound('Message');
  res.status(204).end();
});
