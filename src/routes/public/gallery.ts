import { Router } from 'express';
import { z } from 'zod';
import { parse } from '../../lib/validate.js';
import { GALLERY_CATEGORIES, GalleryImage } from '../../models/GalleryImage.js';

export const galleryRouter = Router();

const query = z.object({ category: z.enum(GALLERY_CATEGORIES).optional() });

galleryRouter.get('/', async (req, res) => {
  const { category } = parse(query, req.query);
  const images = await GalleryImage.find({ isActive: true, ...(category ? { category } : {}) })
    .sort({ sortOrder: 1, createdAt: -1 })
    .lean();
  res.json({
    categories: GALLERY_CATEGORIES,
    images: images.map((i) => ({ id: String(i._id), url: i.url, alt: i.alt, caption: i.caption, category: i.category })),
  });
});
