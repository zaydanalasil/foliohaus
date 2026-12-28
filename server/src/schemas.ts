import { z } from 'zod';

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(128),
  // role is intentionally NOT accepted: self-promotion to admin is impossible.
}).strict();

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(128),
}).strict();

export const profileSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
}).strict();

export const booksQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  genre: z.string().trim().max(200).optional(),
  format: z.enum(['Hardcover', 'Paperback', 'E-Book']).optional(),
  mood: z.string().trim().max(60).optional(),
  minPrice: z.coerce.number().int().min(0).optional(),
  maxPrice: z.coerce.number().int().min(0).optional(),
  inStock: z.enum(['true', 'false', '1', '0']).optional(),
  shelf: z.string().trim().max(120).optional(),
  sort: z.enum(['featured', 'price-asc', 'price-desc', 'rating', 'newest']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(12),
});

export const reviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  title: z.string().trim().min(1).max(120),
  body: z.string().trim().min(2).max(3000),
}).strict();

export const promoValidateSchema = z.object({
  code: z.string().trim().min(1).max(40),
  subtotalCents: z.number().int().min(0),
}).strict();

export const checkoutSchema = z.object({
  items: z.array(z.object({
    bookId: z.number().int().positive(),
    quantity: z.number().int().min(1).max(99),
    // strict: any client-supplied price/total fields are rejected outright;
    // the server only ever prices items from SQLite.
  }).strict()).min(1),
  shippingName: z.string().trim().min(1).max(120),
  shippingAddress: z.string().trim().min(1).max(300),
  shippingCity: z.string().trim().min(1).max(120),
  shippingCountry: z.string().trim().min(1).max(120),
  shippingMethod: z.enum(['Standard', 'Express', 'Local Pickup']),
  promoCode: z.string().trim().max(40).optional(),
  paymentMethod: z.literal('mock_card').default('mock_card'),
}).strict();

export const bookCreateSchema = z.object({
  slug: z.string().trim().min(1).max(160).optional(),
  isbn: z.string().trim().min(1).max(30),
  title: z.string().trim().min(1).max(300),
  author: z.string().trim().min(1).max(200),
  genre: z.string().trim().min(1).max(80),
  format: z.enum(['Hardcover', 'Paperback', 'E-Book']),
  mood: z.string().trim().max(60).default('Reflective'),
  publisher: z.string().trim().max(160).default(''),
  publicationYear: z.number().int().min(1400).max(2100).default(2024),
  pages: z.number().int().min(0).default(0),
  priceCents: z.number().int().min(0),
  stock: z.number().int().min(0).default(0),
  description: z.string().max(8000).default(''),
  sampleExcerpt: z.string().max(20000).default(''),
  coverTheme: z.string().trim().max(60).default('linen'),
  isFeatured: z.boolean().default(false),
  shelfSlugs: z.array(z.string()).optional(),
}).strict();

export const bookUpdateSchema = bookCreateSchema.partial().extend({
  stock: z.number().int().min(0).optional(),
}).strict();

export const orderStatusSchema = z.object({
  status: z.enum(['pending', 'processing', 'shipped', 'delivered', 'cancelled']),
  trackingNumber: z.string().trim().max(80).optional(),
}).strict();

export const promoCreateSchema = z.object({
  code: z.string().trim().min(1).max(40).transform((v) => v.toUpperCase()),
  type: z.enum(['percent', 'fixed']),
  value: z.number().int().min(0),
  minSubtotalCents: z.number().int().min(0).default(0),
  maxUses: z.number().int().min(1).nullable().optional(),
  expiresAt: z.string().datetime().nullable().optional(),
  isActive: z.boolean().default(true),
}).strict();

export const promoUpdateSchema = promoCreateSchema.partial().strict();

export const adminOrdersQuerySchema = z.object({
  status: z.enum(['pending', 'processing', 'shipped', 'delivered', 'cancelled', 'all']).optional(),
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
