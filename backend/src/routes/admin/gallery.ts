import { Router } from 'express';
import { z } from 'zod';
import { notFound } from '../../lib/errors.js';
import { objectId, parse } from '../../lib/validate.js';
import { GALLERY_CATEGORIES, GalleryImage } from '../../models/GalleryImage.js';

export const adminGalleryRouter = Router();

const imageBody = z.object({
  /** Absolute URL (CDN, Cloudinary, S3) or a site-relative path such as /images/x.jpeg served by the Next.js site. */
  url: z
    .string()
    .trim()
    .max(2000)
    .refine((v) => v.startsWith('/') || /^https?:\/\//.test(v), { message: 'Must be an absolute http(s) URL or a path starting with /' }),
  alt: z.string().trim().min(1).max(200),
  caption: z.string().trim().max(300).default(''),
  category: z.enum(GALLERY_CATEGORIES),
  sortOrder: z.number().int().default(0),
  isActive: z.boolean().default(true),
});

function serialize(i: { _id: unknown; url: string; alt: string; caption: string; category: string; sortOrder: number; isActive: boolean }) {
  return { id: String(i._id), url: i.url, alt: i.alt, caption: i.caption, category: i.category, sortOrder: i.sortOrder, isActive: i.isActive };
}

adminGalleryRouter.get('/', async (_req, res) => {
  const images = await GalleryImage.find().sort({ category: 1, sortOrder: 1 }).lean();
  res.json({ data: images.map(serialize) });
});

adminGalleryRouter.post('/', async (req, res) => {
  const body = parse(imageBody, req.body);
  const created = await GalleryImage.create(body);
  res.status(201).json({ image: serialize(created) });
});

adminGalleryRouter.patch('/:id', async (req, res) => {
  const id = parse(objectId, req.params.id);
  const body = parse(imageBody.partial(), req.body);
  const updated = await GalleryImage.findByIdAndUpdate(id, { $set: body }, { returnDocument: 'after', runValidators: true }).lean();
  if (!updated) throw notFound('Image');
  res.json({ image: serialize(updated) });
});

adminGalleryRouter.delete('/:id', async (req, res) => {
  const id = parse(objectId, req.params.id);
  const deleted = await GalleryImage.findByIdAndDelete(id);
  if (!deleted) throw notFound('Image');
  res.status(204).end();
});
