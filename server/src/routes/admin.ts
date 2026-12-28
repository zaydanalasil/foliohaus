import { Router, type Request, type Response, type NextFunction } from 'express';
import { getDb } from '../db/index.js';
import { ApiError, bookView, ok, slugify } from '../lib.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import {
  adminOrdersQuerySchema, bookCreateSchema, bookUpdateSchema,
  orderStatusSchema, promoCreateSchema, promoUpdateSchema,
} from '../schemas.js';
import { cancelOrder, orderDetail } from '../services/orders.js';

const router = Router();
router.use(requireAuth, requireAdmin);

function csvEscape(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function sendCsv(res: Response, filename: string, header: string[], rows: unknown[][]): void {
  const body = [header, ...rows].map((r) => r.map(csvEscape).join(',')).join('\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.status(200).send(body);
}

const TRANSITIONS: Record<string, string[]> = {
  pending: ['processing', 'cancelled'],
  processing: ['shipped', 'cancelled', 'delivered'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: [],
};

router.get('/stats', (_req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDb();
    const revenue = (db.prepare('SELECT COALESCE(SUM(total_cents),0) AS v FROM orders WHERE status != \'cancelled\'').get() as { v: number }).v;
    const active = (db.prepare('SELECT COUNT(*) AS c FROM orders WHERE status IN (\'pending\',\'processing\')').get() as { c: number }).c;
    const lowStock = (db.prepare('SELECT COUNT(*) AS c FROM books WHERE stock <= 5').get() as { c: number }).c;
    const customers = (db.prepare('SELECT COUNT(*) AS c FROM users WHERE role = \'customer\'').get() as { c: number }).c;
    const books = (db.prepare('SELECT COUNT(*) AS c FROM books').get() as { c: number }).c;
    const trendRows = db.prepare(`
      SELECT date(created_at) AS day, COALESCE(SUM(total_cents),0) AS revenue, COUNT(*) AS orders
      FROM orders WHERE status != 'cancelled' AND created_at >= date('now', '-13 days')
      GROUP BY day
    `).all() as { day: string; revenue: number; orders: number }[];
    const byDay = new Map(trendRows.map((r) => [r.day, r]));
    const trend: { date: string; revenueCents: number; orders: number }[] = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000);
      const key = d.toISOString().slice(0, 10);
      const row = byDay.get(key);
      trend.push({ date: key, revenueCents: row?.revenue ?? 0, orders: row?.orders ?? 0 });
    }
    ok(res, { revenueCents: revenue, activeOrders: active, lowStockCount: lowStock, totalCustomers: customers, totalBooks: books, trend });
  } catch (err) { next(err); }
});

// ---- Books CRUD ----
router.post('/books', (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = bookCreateSchema.parse(req.body);
    const db = getDb();
    const slug = body.slug ? slugify(body.slug) : slugify(body.title);
    const dup = db.prepare('SELECT id FROM books WHERE slug = ? OR isbn = ?').get(slug, body.isbn);
    if (dup) throw new ApiError(409, 'BOOK_CONFLICT', 'A book with that slug or ISBN already exists.');
    const info = db.prepare(`
      INSERT INTO books (slug, isbn, title, author, genre, format, mood, publisher, publication_year, pages,
        price_cents, stock, description, sample_excerpt, cover_theme, is_featured)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(slug, body.isbn, body.title, body.author, body.genre, body.format, body.mood, body.publisher,
      body.publicationYear, body.pages, body.priceCents, body.stock, body.description, body.sampleExcerpt,
      body.coverTheme, body.isFeatured ? 1 : 0);
    const id = Number(info.lastInsertRowid);
    if (body.shelfSlugs?.length) assignShelves(id, body.shelfSlugs);
    const book = db.prepare('SELECT * FROM books WHERE id = ?').get(id) as Record<string, unknown>;
    ok(res, bookView(book), 201);
  } catch (err) { next(err); }
});

function assignShelves(bookId: number, shelfSlugs: string[]): void {
  const db = getDb();
  const run = db.transaction(() => {
    db.prepare('DELETE FROM shelf_books WHERE book_id = ?').run(bookId);
    shelfSlugs.forEach((slug, index) => {
      const shelf = db.prepare('SELECT id FROM shelves WHERE slug = ?').get(slugify(slug)) as { id: number } | undefined;
      if (shelf) db.prepare('INSERT OR IGNORE INTO shelf_books (shelf_id, book_id, sort_order) VALUES (?, ?, ?)').run(shelf.id, bookId, index);
    });
  });
  run();
}

router.patch('/books/:id', (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid book id.');
    const body = bookUpdateSchema.parse(req.body);
    const db = getDb();
    const existing = db.prepare('SELECT * FROM books WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) throw new ApiError(404, 'BOOK_NOT_FOUND', 'Book not found.');
    const fields: Record<string, unknown> = {
      slug: existing.slug, isbn: existing.isbn, title: existing.title, author: existing.author,
      genre: existing.genre, format: existing.format, mood: existing.mood, publisher: existing.publisher,
      publication_year: existing.publication_year, pages: existing.pages, price_cents: existing.price_cents,
      stock: existing.stock, description: existing.description, sample_excerpt: existing.sample_excerpt,
      cover_theme: existing.cover_theme, is_featured: existing.is_featured,
    };
    const map: Record<string, string> = {
      slug: 'slug', isbn: 'isbn', title: 'title', author: 'author', genre: 'genre', format: 'format',
      mood: 'mood', publisher: 'publisher', publicationYear: 'publication_year', pages: 'pages',
      priceCents: 'price_cents', stock: 'stock', description: 'description', sampleExcerpt: 'sample_excerpt',
      coverTheme: 'cover_theme',
    };
    for (const [key, col] of Object.entries(map)) {
      if ((body as Record<string, unknown>)[key] !== undefined) fields[col] = (body as Record<string, unknown>)[key];
    }
    if (body.isFeatured !== undefined) fields.is_featured = body.isFeatured ? 1 : 0;
    if (typeof fields.slug === 'string') fields.slug = slugify(fields.slug);
    const dup = db.prepare('SELECT id FROM books WHERE (slug = ? OR isbn = ?) AND id != ?').get(fields.slug, fields.isbn, id);
    if (dup) throw new ApiError(409, 'BOOK_CONFLICT', 'A book with that slug or ISBN already exists.');
    db.prepare(`
      UPDATE books SET slug = ?, isbn = ?, title = ?, author = ?, genre = ?, format = ?, mood = ?, publisher = ?,
        publication_year = ?, pages = ?, price_cents = ?, stock = ?, description = ?, sample_excerpt = ?,
        cover_theme = ?, is_featured = ?, updated_at = datetime('now') WHERE id = ?
    `).run(fields.slug, fields.isbn, fields.title, fields.author, fields.genre, fields.format, fields.mood,
      fields.publisher, fields.publication_year, fields.pages, fields.price_cents, fields.stock,
      fields.description, fields.sample_excerpt, fields.cover_theme, fields.is_featured, id);
    if (body.shelfSlugs) assignShelves(id, body.shelfSlugs);
    const book = db.prepare('SELECT * FROM books WHERE id = ?').get(id) as Record<string, unknown>;
    ok(res, bookView(book));
  } catch (err) { next(err); }
});

router.delete('/books/:id', (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid book id.');
    const db = getDb();
    const orders = db.prepare('SELECT COUNT(*) AS c FROM order_items WHERE book_id = ?').get(id) as { c: number };
    if (orders.c > 0) throw new ApiError(409, 'BOOK_IN_USE', 'This book appears on existing orders and cannot be deleted. Set its stock to 0 instead.');
    const run = db.transaction(() => {
      db.prepare('DELETE FROM books WHERE id = ?').run(id);
    });
    run();
    ok(res, { deleted: true });
  } catch (err) { next(err); }
});

// ---- Orders ----
function filteredOrderNumbers(status?: string, q?: string): string[] {
  const db = getDb();
  const where: string[] = [];
  const params: unknown[] = [];
  if (status && status !== 'all') { where.push('o.status = ?'); params.push(status); }
  if (q) {
    where.push('(o.order_number LIKE ? OR u.email LIKE ?)');
    params.push(`%${q}%`, `%${q}%`);
  }
  const sql = `SELECT o.order_number FROM orders o JOIN users u ON u.id = o.user_id ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY o.created_at DESC, o.id DESC`;
  return (db.prepare(sql).all(...params) as { order_number: string }[]).map((r) => r.order_number);
}

router.get('/orders', (req: Request, res: Response, next: NextFunction) => {
  try {
    const q = adminOrdersQuerySchema.parse(req.query);
    const numbers = filteredOrderNumbers(q.status, q.q);
    const total = numbers.length;
    const pageNumbers = numbers.slice((q.page - 1) * q.limit, q.page * q.limit);
    ok(res, {
      items: pageNumbers.map((n) => orderDetail(n)),
      total, page: q.page, limit: q.limit, pages: Math.max(1, Math.ceil(total / q.limit)),
    });
  } catch (err) { next(err); }
});

router.patch('/orders/:id/status', (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = orderStatusSchema.parse(req.body);
    const db = getDb();
    const raw = req.params.id;
    const order = /^\d+$/.test(raw)
      ? db.prepare('SELECT * FROM orders WHERE id = ?').get(Number(raw))
      : db.prepare('SELECT * FROM orders WHERE order_number = ?').get(raw);
    if (!order) throw new ApiError(404, 'ORDER_NOT_FOUND', 'Order not found.');
    const current = order as { id: number; order_number: string; status: string };
    if (body.status === 'cancelled') {
      cancelOrder(current.order_number);
      ok(res, orderDetail(current.order_number));
      return;
    }
    if (!(TRANSITIONS[current.status] ?? []).includes(body.status)) {
      throw new ApiError(409, 'INVALID_TRANSITION', `Cannot move an order from "${current.status}" to "${body.status}".`);
    }
    db.prepare('UPDATE orders SET status = ?, tracking_number = COALESCE(?, tracking_number), updated_at = datetime(\'now\') WHERE id = ?')
      .run(body.status, body.trackingNumber ?? null, current.id);
    ok(res, orderDetail(current.order_number));
  } catch (err) { next(err); }
});

// ---- Promos ----
function promoView(row: Record<string, unknown>) {
  return {
    id: row.id, code: row.code, type: row.type, value: row.value,
    minSubtotalCents: row.min_subtotal_cents, maxUses: row.max_uses, usedCount: row.used_count,
    expiresAt: row.expires_at, isActive: Boolean(row.is_active),
  };
}

router.get('/promos', (_req: Request, res: Response, next: NextFunction) => {
  try {
    const rows = getDb().prepare('SELECT * FROM promos ORDER BY code').all() as Record<string, unknown>[];
    ok(res, rows.map(promoView));
  } catch (err) { next(err); }
});

router.post('/promos', (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = promoCreateSchema.parse(req.body);
    const db = getDb();
    if (db.prepare('SELECT id FROM promos WHERE code = ?').get(body.code)) {
      throw new ApiError(409, 'PROMO_EXISTS', 'A promo with that code already exists.');
    }
    const info = db.prepare(`
      INSERT INTO promos (code, type, value, min_subtotal_cents, max_uses, expires_at, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(body.code, body.type, body.value, body.minSubtotalCents, body.maxUses ?? null, body.expiresAt ?? null, body.isActive ? 1 : 0);
    const row = db.prepare('SELECT * FROM promos WHERE id = ?').get(Number(info.lastInsertRowid)) as Record<string, unknown>;
    ok(res, promoView(row), 201);
  } catch (err) { next(err); }
});

router.patch('/promos/:id', (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid promo id.');
    const body = promoUpdateSchema.parse(req.body);
    const db = getDb();
    const existing = db.prepare('SELECT * FROM promos WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) throw new ApiError(404, 'PROMO_NOT_FOUND', 'Promo not found.');
    const merged = {
      code: body.code ?? existing.code, type: body.type ?? existing.type, value: body.value ?? existing.value,
      min_subtotal_cents: body.minSubtotalCents ?? existing.min_subtotal_cents,
      max_uses: body.maxUses !== undefined ? body.maxUses : existing.max_uses,
      expires_at: body.expiresAt !== undefined ? body.expiresAt : existing.expires_at,
      is_active: body.isActive !== undefined ? (body.isActive ? 1 : 0) : existing.is_active,
    };
    db.prepare('UPDATE promos SET code = ?, type = ?, value = ?, min_subtotal_cents = ?, max_uses = ?, expires_at = ?, is_active = ? WHERE id = ?')
      .run(merged.code, merged.type, merged.value, merged.min_subtotal_cents, merged.max_uses, merged.expires_at, merged.is_active, id);
    const row = db.prepare('SELECT * FROM promos WHERE id = ?').get(id) as Record<string, unknown>;
    ok(res, promoView(row));
  } catch (err) { next(err); }
});

// ---- CSV exports ----
router.get('/export/orders.csv', (req: Request, res: Response, next: NextFunction) => {
  try {
    const q = adminOrdersQuerySchema.parse({ ...req.query, page: 1, limit: 100 });
    const numbers = filteredOrderNumbers(q.status, q.q);
    const rows = numbers.map((n) => orderDetail(n)!).map((o) => [
      o.orderNumber, o.status, o.userEmail, o.subtotalCents, o.discountCents, o.shippingCents, o.taxCents, o.totalCents,
      o.promoCode ?? '', o.shippingMethod, o.trackingNumber ?? '', o.createdAt,
    ]);
    sendCsv(res, 'foliohaus-orders.csv',
      ['order_number', 'status', 'email', 'subtotal_cents', 'discount_cents', 'shipping_cents', 'tax_cents', 'total_cents', 'promo_code', 'shipping_method', 'tracking_number', 'created_at'],
      rows);
  } catch (err) { next(err); }
});

router.get('/export/low-stock.csv', (_req: Request, res: Response, next: NextFunction) => {
  try {
    const rows = getDb().prepare('SELECT * FROM books WHERE stock <= 5 ORDER BY stock ASC, title ASC').all() as Record<string, unknown>[];
    sendCsv(res, 'foliohaus-low-stock.csv',
      ['id', 'slug', 'title', 'author', 'isbn', 'genre', 'format', 'stock', 'price_cents'],
      rows.map((b) => [b.id, b.slug, b.title, b.author, b.isbn, b.genre, b.format, b.stock, b.price_cents]));
  } catch (err) { next(err); }
});

export default router;
