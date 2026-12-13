import { Schema, model, Types, type InferSchemaType } from 'mongoose';

export const DIETARY_LABELS = ['vegetarian', 'vegan', 'spicy', 'gluten-free', 'halal', 'contains-nuts'] as const;
export type DietaryLabel = (typeof DIETARY_LABELS)[number];

const optionSchema = new Schema({
  name: { type: String, required: true, trim: true },
  priceDeltaCents: { type: Number, default: 0, min: 0 },
  isAvailable: { type: Boolean, default: true },
  sortOrder: { type: Number, default: 0 },
});

const optionGroupSchema = new Schema({
  name: { type: String, required: true, trim: true },
  /** Customer must pick at least minSelect options when required. */
  required: { type: Boolean, default: false },
  minSelect: { type: Number, default: 0, min: 0 },
  maxSelect: { type: Number, default: 1, min: 1 },
  sortOrder: { type: Number, default: 0 },
  options: { type: [optionSchema], default: [] },
});

const menuItemSchema = new Schema(
  {
    categoryId: { type: Schema.Types.ObjectId, ref: 'Category', required: true, index: true },
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    description: { type: String, default: '' },
    /** Prices are stored in integer cents to avoid floating-point money. */
    priceCents: { type: Number, required: true, min: 0 },
    /** False while the restaurant has not confirmed a price (PRD open question). Item cannot be ordered. */
    isPriceConfirmed: { type: Boolean, default: true },
    imageUrl: { type: String, default: '' },
    imageAlt: { type: String, default: '' },
    dietaryLabels: { type: [String], enum: DIETARY_LABELS, default: [] },
    isAvailable: { type: Boolean, default: true },
    isFeatured: { type: Boolean, default: false },
    sortOrder: { type: Number, default: 0 },
    optionGroups: { type: [optionGroupSchema], default: [] },
  },
  { timestamps: true },
);

menuItemSchema.index({ categoryId: 1, sortOrder: 1 });

export type MenuItemDoc = InferSchemaType<typeof menuItemSchema> & { _id: Types.ObjectId };
export type OptionGroupDoc = InferSchemaType<typeof optionGroupSchema> & { _id: Types.ObjectId };
export type OptionDoc = InferSchemaType<typeof optionSchema> & { _id: Types.ObjectId };
export const MenuItem = model('MenuItem', menuItemSchema);
