import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { connectDb, disconnectDb } from '../db/connect.js';
import { AdminUser } from '../models/AdminUser.js';
import { Category } from '../models/Category.js';
import { GalleryImage } from '../models/GalleryImage.js';
import { MenuItem } from '../models/MenuItem.js';
import { SEED_GALLERY, SEED_MENU } from './seedData.js';

export interface SeedResult {
  categories: number;
  items: number;
  galleryImages: number;
  adminCreated: boolean;
}

/**
 * Idempotent: categories, items and gallery images are matched by slug/url and updated in place.
 * Existing option groups are replaced (ids regenerate), so run before go-live, not after orders exist.
 * Availability (`isAvailable`) is only set on first insert so the admin "sold out" toggle survives re-seeding.
 */
export async function seedDatabase({ log = console.log }: { log?: (msg: string) => void } = {}): Promise<SeedResult> {
  let categories = 0;
  let items = 0;

  for (const [ci, cat] of SEED_MENU.entries()) {
    const category = await Category.findOneAndUpdate(
      { slug: cat.slug },
      { $set: { name: cat.name, description: cat.description, sortOrder: ci, isActive: true } },
      { returnDocument: 'after', upsert: true },
    );
    categories++;

    for (const [ii, item] of cat.items.entries()) {
      await MenuItem.findOneAndUpdate(
        { slug: item.slug },
        {
          $set: {
            categoryId: category._id,
            name: item.name,
            description: item.description,
            priceCents: item.priceCents,
            isPriceConfirmed: item.isPriceConfirmed ?? true,
            dietaryLabels: item.dietaryLabels ?? [],
            isFeatured: item.isFeatured ?? false,
            sortOrder: ii,
            imageUrl: item.imageUrl ?? '',
            imageAlt: item.imageAlt ?? '',
            optionGroups: (item.optionGroups ?? []).map((g, gi) => ({
              name: g.name,
              required: g.required ?? false,
              minSelect: g.minSelect ?? (g.required ? 1 : 0),
              maxSelect: g.maxSelect ?? 1,
              sortOrder: gi,
              options: g.options.map((o, oi) => ({ name: o.name, priceDeltaCents: o.priceDeltaCents ?? 0, isAvailable: true, sortOrder: oi })),
            })),
          },
          $setOnInsert: { isAvailable: item.isPriceConfirmed !== false },
        },
        { returnDocument: 'after', upsert: true },
      );
      items++;
    }
  }
  log(`[seed] ${categories} categories, ${items} menu items upserted`);

  // Categories this seed does not know about (e.g. slugs from an older seed) are hidden from
  // the public menu, not deleted, so nothing is lost and admin can re-enable or remove them.
  const retired = await Category.updateMany({ slug: { $nin: SEED_MENU.map((c) => c.slug) }, isActive: true }, { $set: { isActive: false } });
  if (retired.modifiedCount) log(`[seed] ${retired.modifiedCount} categories not in the seed were set inactive`);

  // Items whose slug the seed no longer lists are moved into a hidden "Retired" category so they
  // disappear from the public menu but stay visible (and deletable) in the admin dashboard.
  const seedItemSlugs = SEED_MENU.flatMap((c) => c.items.map((i) => i.slug));
  const staleItemCount = await MenuItem.countDocuments({ slug: { $nin: seedItemSlugs } });
  if (staleItemCount) {
    const retiredCategory = await Category.findOneAndUpdate(
      { slug: 'retired' },
      { $set: { name: 'Retired (not shown)', description: 'Dishes no longer on the menu. Delete them here when no longer needed.', sortOrder: 999, isActive: false } },
      { returnDocument: 'after', upsert: true },
    );
    await MenuItem.updateMany({ slug: { $nin: seedItemSlugs }, categoryId: { $ne: retiredCategory._id } }, { $set: { categoryId: retiredCategory._id } });
    log(`[seed] ${staleItemCount} items not in the seed were moved to the hidden "Retired" category`);
  }

  let galleryImages = 0;
  for (const [gi, img] of SEED_GALLERY.entries()) {
    await GalleryImage.findOneAndUpdate(
      { url: img.url },
      { $set: { alt: img.alt, caption: img.caption ?? '', category: img.category, sortOrder: gi }, $setOnInsert: { isActive: true } },
      { returnDocument: 'after', upsert: true },
    );
    galleryImages++;
  }
  log(`[seed] ${galleryImages} gallery images upserted`);

  let adminCreated = false;
  if (env.ADMIN_EMAIL && env.ADMIN_PASSWORD) {
    const exists = await AdminUser.exists({ email: env.ADMIN_EMAIL.toLowerCase() });
    if (!exists) {
      await AdminUser.create({
        email: env.ADMIN_EMAIL,
        passwordHash: await bcrypt.hash(env.ADMIN_PASSWORD, 10),
        name: 'Owner',
        role: 'owner',
      });
      adminCreated = true;
      log(`[seed] admin user created: ${env.ADMIN_EMAIL}`);
    } else {
      log(`[seed] admin user already exists: ${env.ADMIN_EMAIL}`);
    }
  } else {
    log('[seed] ADMIN_EMAIL / ADMIN_PASSWORD not set, skipping admin user');
  }

  return { categories, items, galleryImages, adminCreated };
}

const isCli = process.argv[1] && /seed\.(ts|js)$/.test(process.argv[1]);
if (isCli) {
  connectDb()
    .then(() => seedDatabase())
    .then(() => disconnectDb())
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[seed] failed', err);
      process.exit(1);
    });
}
