import { Schema, model, type InferSchemaType } from 'mongoose';

export const GALLERY_CATEGORIES = ['interior', 'dishes', 'events', 'customers'] as const;

const galleryImageSchema = new Schema(
  {
    url: { type: String, required: true },
    alt: { type: String, required: true },
    caption: { type: String, default: '' },
    category: { type: String, enum: GALLERY_CATEGORIES, required: true, index: true },
    sortOrder: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export type GalleryImageDoc = InferSchemaType<typeof galleryImageSchema>;
export const GalleryImage = model('GalleryImage', galleryImageSchema);
