import { Router } from 'express';
import { Types } from 'mongoose';
import { Category } from '../../models/Category.js';
import { MenuItem, type MenuItemDoc } from '../../models/MenuItem.js';
import { notFound } from '../../lib/errors.js';
import { serializeCategory, serializeMenuItem } from '../../lib/serializers.js';

export const menuRouter = Router();

/** Full menu grouped by category. Unavailable items are included with canOrder=false so the UI can show "sold out". */
menuRouter.get('/', async (_req, res) => {
  const categories = await Category.find({ isActive: true }).sort({ sortOrder: 1, name: 1 }).lean();
  const items = await MenuItem.find({ categoryId: { $in: categories.map((c) => c._id) } })
    .sort({ sortOrder: 1, name: 1 })
    .lean();
  const byCategory = new Map<string, ReturnType<typeof serializeMenuItem>[]>();
  for (const item of items) {
    const key = String(item.categoryId);
    if (!byCategory.has(key)) byCategory.set(key, []);
    byCategory.get(key)!.push(serializeMenuItem(item as unknown as MenuItemDoc));
  }
  res.json({
    categories: categories.map((c) => ({ ...serializeCategory(c), items: byCategory.get(String(c._id)) ?? [] })),
  });
});

/** Dishes flagged for the home-page hero / "popular" section. */
menuRouter.get('/featured', async (_req, res) => {
  const items = await MenuItem.find({ isFeatured: true, isAvailable: true }).sort({ sortOrder: 1 }).limit(8).lean();
  res.json({ items: items.map((i) => serializeMenuItem(i as unknown as MenuItemDoc)) });
});

menuRouter.get('/items/:idOrSlug', async (req, res) => {
  const key = req.params.idOrSlug as string;
  const query = Types.ObjectId.isValid(key) && key.length === 24 ? { _id: key } : { slug: key.toLowerCase() };
  const item = await MenuItem.findOne(query).lean();
  if (!item) throw notFound('Menu item');
  const category = await Category.findById(item.categoryId).lean();
  res.json({ item: serializeMenuItem(item as unknown as MenuItemDoc), category: category ? serializeCategory(category) : null });
});
