import type { Response } from 'express';

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function ok(res: Response, data: unknown, status = 200): void {
  res.status(status).json({ data });
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

export function formatPrice(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

const SORTS: Record<string, string> = {
  featured: 'is_featured DESC, rating_avg DESC, created_at DESC',
  'price-asc': 'price_cents ASC',
  'price-desc': 'price_cents DESC',
  rating: 'rating_avg DESC, rating_count DESC',
  newest: 'created_at DESC, id DESC',
};

export function sortClause(sort?: string): string {
  return SORTS[sort ?? 'featured'] ?? SORTS.featured;
}

export const SHIPPING_METHODS = ['Standard', 'Express', 'Local Pickup'] as const;
export type ShippingMethod = (typeof SHIPPING_METHODS)[number];

export function shippingCostCents(method: string): number {
  if (method === 'Express') return 999;
  if (method === 'Local Pickup') return 0;
  return 499;
}

export function publicUser(row: { id: number; name: string; email: string; role: string; created_at: string }) {
  return { id: row.id, name: row.name, email: row.email, role: row.role, createdAt: row.created_at };
}

export function bookView(row: Record<string, unknown>) {
  return {
    id: row.id, slug: row.slug, isbn: row.isbn, title: row.title, author: row.author,
    genre: row.genre, format: row.format, mood: row.mood, publisher: row.publisher,
    publicationYear: row.publication_year, pages: row.pages, priceCents: row.price_cents,
    stock: row.stock, description: row.description, sampleExcerpt: row.sample_excerpt,
    coverTheme: row.cover_theme, ratingAvg: row.rating_avg, ratingCount: row.rating_count,
    isFeatured: Boolean(row.is_featured), createdAt: row.created_at,
  };
}
