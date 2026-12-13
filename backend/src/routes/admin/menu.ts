import { Router } from 'express';
import { z } from 'zod';
import { conflict, notFound } from '../../lib/errors.js';
import { objectId, parse, slugify } from '../../lib/validate.js';
import { serializeCategory, serializeMenuItem } from '../../lib/serializers.js';
import { Category } from '../../models/Category.js';
import { DIETARY_LABELS, MenuItem, type MenuItemDoc } from '../../models/MenuItem.js';

export const adminMenuRouter = Router();

// ---------- Categories ----------

const categoryBody = z.object({
  name: z.string().trim().min(1).max(80),
  slug: z.string().trim().min(1).max(80).optional(),
  description: z.string().trim().max(500).default(''),
  sortOrder: z.number().int().default(0),
  isActive: z.boolean().default(true),
});

adminMenuRouter.get('/categories', async (_req, res) => {
  const categories = await Category.find().sort({ sortOrder: 1, name: 1 }).lean();
  const counts = await MenuItem.aggregate<{ _id: unknown; count: number }>([{ $group: { _id: '$categoryId', count: { $sum: 1 } } }]);
  const countById = new Map(counts.map((c) => [String(c._id), c.count]));
  res.json({ data: categories.map((c) => ({ ...serializeCategory(c), itemCount: countById.get(String(c._id)) ?? 0 })) });
});

adminMenuRouter.post('/categories', async (req, res) => {
  const body = parse(categoryBody, req.body);
  const created = await Category.create({ ...body, slug: body.slug ? slugify(body.slug) : slugify(body.name) });
  res.status(201).json({ category: serializeCategory(created) });
});

adminMenuRouter.patch('/categories/:id', async (req, res) => {
  const id = parse(objectId, req.params.id);
  const body = parse(categoryBody.partial(), req.body);
  if (body.slug) body.slug = slugify(body.slug);
  const updated = await Category.findByIdAndUpdate(id, { $set: body }, { returnDocument: 'after', runValidators: true });
  if (!updated) throw notFound('Category');
  res.json({ category: serializeCategory(updated) });
});

adminMenuRouter.delete('/categories/:id', async (req, res) => {
  const id = parse(objectId, req.params.id);
  const itemCount = await MenuItem.countDocuments({ categoryId: id });
  if (itemCount > 0) throw conflict(`Category still has ${itemCount} item(s). Move or delete them first, or set isActive=false to hide it.`);
  const deleted = await Category.findByIdAndDelete(id);
  if (!deleted) throw notFound('Category');
  res.status(204).end();
});

// ---------- Items ----------

const optionBody = z.object({
  name: z.string().trim().min(1).max(80),
  priceDeltaCents: z.number().int().min(0).default(0),
  isAvailable: z.boolean().default(true),
  sortOrder: z.number().int().default(0),
});

const optionGroupBody = z
  .object({
    name: z.string().trim().min(1).max(80),
    required: z.boolean().default(false),
    minSelect: z.number().int().min(0).default(0),
    maxSelect: z.number().int().min(1).default(1),
    sortOrder: z.number().int().default(0),
    options: z.array(optionBody).min(1),
  })
  .refine((g) => g.minSelect <= g.maxSelect, { message: 'minSelect must be <= maxSelect', path: ['minSelect'] });

const itemBody = z.object({
  categoryId: objectId,
  name: z.string().trim().min(1).max(120),
  slug: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(1000).default(''),
  priceCents: z.number().int().min(0),
  isPriceConfirmed: z.boolean().default(true),
  imageUrl: z.string().trim().max(2000).default(''),
  imageAlt: z.string().trim().max(200).default(''),
  dietaryLabels: z.array(z.enum(DIETARY_LABELS)).default([]),
  isAvailable: z.boolean().default(true),
  isFeatured: z.boolean().default(false),
  sortOrder: z.number().int().default(0),
  /** Replaced wholesale on PATCH (option ids are regenerated). */
  optionGroups: z.array(optionGroupBody).default([]),
});

const itemsQuery = z.object({ categoryId: objectId.optional() });

adminMenuRouter.get('/items', async (req, res) => {
  const { categoryId } = parse(itemsQuery, req.query);
  const items = await MenuItem.find(categoryId ? { categoryId } : {}).sort({ categoryId: 1, sortOrder: 1, name: 1 }).lean();
  res.json({ data: items.map((i) => serializeMenuItem(i as unknown as MenuItemDoc, { admin: true })) });
});

adminMenuRouter.post('/items', async (req, res) => {
  const body = parse(itemBody, req.body);
  if (!(await Category.exists({ _id: body.categoryId }))) throw notFound('Category');
  const created = await MenuItem.create({ ...body, slug: slugify(body.slug ?? body.name) });
  res.status(201).json({ item: serializeMenuItem(created as unknown as MenuItemDoc, { admin: true }) });
});

adminMenuRouter.get('/items/:id', async (req, res) => {
  const id = parse(objectId, req.params.id);
  const item = await MenuItem.findById(id).lean();
  if (!item) throw notFound('Menu item');
  res.json({ item: serializeMenuItem(item as unknown as MenuItemDoc, { admin: true }) });
});

adminMenuRouter.patch('/items/:id', async (req, res) => {
  const id = parse(objectId, req.params.id);
  const body = parse(itemBody.partial(), req.body);
  if (body.slug) body.slug = slugify(body.slug);
  if (body.categoryId && !(await Category.exists({ _id: body.categoryId }))) throw notFound('Category');
  const updated = await MenuItem.findByIdAndUpdate(id, { $set: body }, { returnDocument: 'after', runValidators: true });
  if (!updated) throw notFound('Menu item');
  res.json({ item: serializeMenuItem(updated as unknown as MenuItemDoc, { admin: true }) });
});

/** Quick "sold out" toggle for the kitchen. */
adminMenuRouter.patch('/items/:id/availability', async (req, res) => {
  const id = parse(objectId, req.params.id);
  const { isAvailable } = parse(z.object({ isAvailable: z.boolean() }), req.body);
  const updated = await MenuItem.findByIdAndUpdate(id, { $set: { isAvailable } }, { returnDocument: 'after' });
  if (!updated) throw notFound('Menu item');
  res.json({ item: serializeMenuItem(updated as unknown as MenuItemDoc, { admin: true }) });
});

adminMenuRouter.delete('/items/:id', async (req, res) => {
  const id = parse(objectId, req.params.id);
  const deleted = await MenuItem.findByIdAndDelete(id);
  if (!deleted) throw notFound('Menu item');
  res.status(204).end();
});
