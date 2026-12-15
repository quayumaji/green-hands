import type { DietaryLabel } from '../models/MenuItem.js';
import type { GalleryCategory } from './seedGallery.js';

/**
 * The live menu, mirrored from the website (green-hands/src/data/fallback.ts keeps an
 * offline copy of the same data). Prices in cents. Category and item slugs double as the
 * anchors used by the site's menu page (/menu#rice, /menu/jollof-rice), so do not rename
 * them without updating the frontend.
 *
 * Images are URLs the frontend can serve: "/images/x.jpeg" lives in green-hands/public.
 * Replace with CDN URLs once professional photos are supplied.
 *
 * Dietary labels remain provisional until the restaurant confirms them.
 */

export interface SeedOption {
  name: string;
  priceDeltaCents?: number;
}
export interface SeedOptionGroup {
  name: string;
  required?: boolean;
  minSelect?: number;
  maxSelect?: number;
  options: SeedOption[];
}
export interface SeedItem {
  name: string;
  slug: string;
  description: string;
  priceCents: number;
  isPriceConfirmed?: boolean;
  dietaryLabels?: DietaryLabel[];
  isFeatured?: boolean;
  imageUrl?: string;
  imageAlt?: string;
  optionGroups?: SeedOptionGroup[];
}
export interface SeedCategory {
  name: string;
  slug: string;
  description: string;
  items: SeedItem[];
}
export interface SeedGalleryImage {
  url: string;
  alt: string;
  caption?: string;
  category: GalleryCategory;
}

const single = (name: string, options: string[]): SeedOptionGroup => ({
  name,
  required: true,
  minSelect: 1,
  maxSelect: 1,
  options: options.map((o) => ({ name: o })),
});

const PROTEIN_RICE = single('Protein', ['Beef', 'Stew chicken', 'Fried chicken', 'Fried turkey', 'Stew turkey', 'Fried fish', 'Stew fish', 'Assorted goat meat']);
const SWALLOW_CHOICE = single('Swallow', ['Fufu / Okele', 'Amala / Yam', 'Eba / Garri', 'Poundo yam']);
const PROTEIN_SWALLOW = single('Protein', ['Beef', 'Chicken', 'Turkey', 'Fish']);

export const SEED_MENU: SeedCategory[] = [
  {
    name: 'Fast food & snacks',
    slug: 'fast-food',
    description: 'Something satisfying, any time of day.',
    items: [
      {
        name: 'Mega Fries',
        slug: 'mega-fries',
        description: 'Fried French fries baked with melted cheddar, mozzarella, and crispy bacon.',
        priceCents: 1499,
        isFeatured: true,
        imageUrl: '/images/image-3.jpeg',
        imageAlt: 'Loaded fries topped with melted cheese, bacon, and green onions',
      },
      {
        name: 'Chicken Wings',
        slug: 'chicken-wings',
        description: 'Fried chicken wings tossed with your choice of BBQ or buffalo sauce.',
        priceCents: 799,
        imageUrl: '/images/image-4.jpeg',
        imageAlt: 'Seasoned chicken wings grilling over charcoal',
        optionGroups: [single('Sauce', ['BBQ', 'Buffalo'])],
      },
      {
        name: 'Shawarma',
        slug: 'shawarma',
        description: 'Chicken with cabbage, carrot, mayonnaise, ketchup, and lemon juice.',
        priceCents: 1499,
        imageUrl: '/images/image-5.jpeg',
        imageAlt: 'Chicken shawarma wraps filled with chicken, vegetables, and creamy sauce',
      },
      {
        name: 'Quesadillas',
        slug: 'quesadillas',
        description: 'Cheddar cheese with your choice of chicken or steak, served with sour cream and salsa.',
        priceCents: 1499,
        imageUrl: '/images/image-6.jpeg',
        imageAlt: 'Stacked quesadillas with melted cheese, peppers, and a savory filling',
        optionGroups: [single('Protein', ['Chicken', 'Steak'])],
      },
      {
        name: 'Vegetable Quesadillas',
        slug: 'vegetable-quesadillas',
        description: 'Cheddar, tomatoes, onions, green and red peppers, served with sour cream and salsa.',
        priceCents: 1499,
        // The printed menu also lists chicken in this dish; confirm ingredients before marking vegetarian.
        dietaryLabels: ['vegetarian'],
        imageUrl: '/images/image-7.jpeg',
        imageAlt: 'Vegetable quesadillas stacked with peppers, corn, beans, and melted cheese',
      },
    ],
  },
  {
    name: 'Rice plates',
    slug: 'rice',
    description: 'Served with plantains and your choice of protein, where listed.',
    items: [
      {
        name: 'Jollof Rice',
        slug: 'jollof-rice',
        description: 'Rice cooked with fresh tomatoes, tomato paste, pepper, onions, chicken broth, bouillon, and oil. Served with plantains and your choice of protein.',
        priceCents: 1600,
        dietaryLabels: ['spicy'],
        isFeatured: true,
        imageUrl: '/images/image-8.jpeg',
        imageAlt: 'Jollof rice cooked with red and green peppers',
        optionGroups: [PROTEIN_RICE],
      },
      {
        name: 'Ofada Rice & Ofada Stew',
        slug: 'ofada-rice',
        description: 'Ofada rice with assorted meats, red and green pepper, palm oil, scotch bonnet, dried fish, crayfish, and locust beans. Served with plantains.',
        priceCents: 1900,
        dietaryLabels: ['spicy'],
        isFeatured: true,
        imageUrl: '/images/image-9.jpeg',
        imageAlt: 'Ofada rice served with spicy stew, assorted meats, and an egg',
      },
      {
        name: 'Wings or Fish Fillet with Fries',
        slug: 'wings-fish-fries',
        description: 'Seasoned fries served with your choice of chicken wings or fish fillet.',
        priceCents: 1600,
        imageUrl: '/images/image-10.jpeg',
        imageAlt: 'Golden fried fish fillet served with seasoned fries',
        optionGroups: [single('Choose one', ['Chicken wings', 'Fish fillet'])],
      },
    ],
  },
  {
    name: 'Soups & swallow',
    slug: 'swallow',
    description: 'Choose your swallow and protein to make it your own.',
    items: [
      {
        name: 'Gbegiri / Ewedu',
        slug: 'gbegiri-ewedu',
        description: 'Brown beans and jute-leaf stew with crayfish, palm oil, and seasoning, served with assorted meat.',
        priceCents: 1700,
        imageUrl: '/images/image-11.jpeg',
        imageAlt: 'Gbegiri and green Ewedu served with assorted meat',
        optionGroups: [SWALLOW_CHOICE, PROTEIN_SWALLOW],
      },
      {
        name: 'Egusi',
        slug: 'egusi',
        description: 'Ground melon seed cooked with palm oil, pepper, smoked fish, tripe, beef, iru, and spinach.',
        priceCents: 1700,
        dietaryLabels: ['spicy'],
        isFeatured: true,
        imageUrl: '/images/image-12.jpeg',
        imageAlt: 'Egusi soup with leafy greens and assorted meats',
        optionGroups: [SWALLOW_CHOICE, PROTEIN_SWALLOW],
      },
      {
        name: 'Spinach / Efo Riro',
        slug: 'efo-riro',
        description: 'Spinach simmered with palm oil, onion, pepper, smoked fish, crayfish, beef, tripe, and iru.',
        priceCents: 1700,
        dietaryLabels: ['spicy'],
        imageUrl: '/images/image-13.jpeg',
        imageAlt: 'Spinach Efo Riro simmered with peppers and assorted meats',
        optionGroups: [SWALLOW_CHOICE, PROTEIN_SWALLOW],
      },
    ],
  },
  {
    name: 'Extras',
    slug: 'extras',
    description: 'A little something extra for the table.',
    items: [
      { name: 'Moin Moin', slug: 'moin-moin', description: 'A savory, steamed bean pudding.', priceCents: 500, dietaryLabels: ['vegetarian'], imageUrl: '/images/image-15.jpeg', imageAlt: 'Steamed Moin Moin bean pudding wrapped in leaves' },
      { name: 'Plantain / Dodo', slug: 'plantain', description: 'Sweet plantains, fried until golden.', priceCents: 299, dietaryLabels: ['vegetarian', 'vegan'], imageUrl: '/images/image-14.jpeg', imageAlt: 'Golden fried plantain slices' },
      { name: 'Beans', slug: 'beans', description: 'A hearty side of beans.', priceCents: 399, dietaryLabels: ['vegetarian'], imageAlt: 'A side of beans' },
      { name: 'Iyan', slug: 'iyan', description: 'Pounded yam.', priceCents: 199, dietaryLabels: ['vegetarian', 'vegan'], imageUrl: '/images/image-18.jpeg', imageAlt: 'White pounded yam being stirred in a bowl' },
      { name: 'Amala', slug: 'amala', description: 'A soft, traditional yam-flour swallow.', priceCents: 199, dietaryLabels: ['vegetarian', 'vegan'], imageUrl: '/images/image-16.jpeg', imageAlt: 'Portions of Amala, a traditional yam-flour swallow' },
      { name: 'Eba', slug: 'eba', description: 'A classic garri swallow.', priceCents: 199, dietaryLabels: ['vegetarian', 'vegan'], imageUrl: '/images/image-17.jpeg', imageAlt: 'Golden Eba portions served on a plate' },
      { name: 'Fufu', slug: 'fufu', description: 'A soft, smooth traditional swallow, perfect with your favorite soup.', priceCents: 199, dietaryLabels: ['vegetarian', 'vegan'], imageUrl: '/images/image-19.jpeg', imageAlt: 'Three smooth white portions of Fufu served on a plate' },
      { name: 'Jollof Rice (side)', slug: 'jollof-rice-side', description: 'A side of our tomato-rich Jollof Rice.', priceCents: 399, dietaryLabels: ['spicy'], imageUrl: '/images/image-8.jpeg', imageAlt: 'A serving of Jollof Rice cooked with peppers' },
    ],
  },
];

export const SEED_GALLERY: SeedGalleryImage[] = [
  { url: '/images/image-1.jpg', alt: 'Jollof rice with peppers, grilled fish, and skewers', caption: 'Jollof rice, grilled fish & sides', category: 'dishes' },
  { url: '/images/image-8.jpeg', alt: 'Jollof rice cooked with red and green peppers', caption: 'Jollof Rice', category: 'dishes' },
  { url: '/images/image-9.jpeg', alt: 'Ofada rice served with spicy stew, assorted meats, and an egg', caption: 'Ofada Rice & Stew', category: 'dishes' },
  { url: '/images/image-12.jpeg', alt: 'Egusi soup with leafy greens and assorted meats', caption: 'Egusi', category: 'dishes' },
  { url: '/images/image-13.jpeg', alt: 'Spinach Efo Riro simmered with peppers and assorted meats', caption: 'Efo Riro', category: 'dishes' },
  { url: '/images/image-2.jpg', alt: 'Loaded fries with melted cheese and grilled onions', caption: 'Mega Fries', category: 'dishes' },
  { url: '/images/image-11.jpeg', alt: 'Gbegiri and green Ewedu served with assorted meat', caption: 'Gbegiri / Ewedu', category: 'dishes' },
  { url: '/images/image-15.jpeg', alt: 'Steamed Moin Moin bean pudding wrapped in leaves', caption: 'Moin Moin', category: 'dishes' },
];
