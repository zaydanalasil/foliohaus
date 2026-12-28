import { Router, type Request, type Response, type NextFunction } from 'express';
import { getDb } from '../db/index.js';
import { ApiError, bookView, ok, sortClause } from '../lib.js';
import { requireAuth } from '../middleware/auth.js';
import { booksQuerySchema, reviewSchema } from '../schemas.js';

const router = Router();

export function recomputeRating(bookId: number): void {
  const db = getDb();
  db.prepare(`
    UPDATE books SET
      rating_count = (SELECT COUNT(*) FROM reviews WHERE book_id = ?),
      rating_avg = COALESCE((SELECT AVG(rating) FROM reviews WHERE book_id = ?), 0),
      updated_at = datetime('now')
    WHERE id = ?
  `).run(bookId, bookId, bookId);
}

router.get('/books', (req: Request, res: Response, next: NextFunction) => {
  try {
    const q = booksQuerySchema.parse(req.query);
    const db = getDb();
    const where: string[] = [];
    const params: unknown[] = [];
    if (q.q) {
      where.push('(title LIKE ? OR author LIKE ? OR isbn LIKE ?)');
      const like = `%${q.q}%`;
      params.push(like, like, like);
    }
    if (q.genre) {
      const genres = q.genre.split(',').map((g) => g.trim()).filter(Boolean);
      if (genres.length) {
        where.push(`genre IN (${genres.map(() => '?').join(', ')})`);
        params.push(...genres);
      }
    }
    if (q.format) { where.push('format = ?'); params.push(q.format); }
    if (q.mood) { where.push('mood = ?'); params.push(q.mood); }
    if (q.minPrice !== undefined) { where.push('price_cents >= ?'); params.push(q.minPrice); }
    if (q.maxPrice !== undefined) { where.push('price_cents <= ?'); params.push(q.maxPrice); }
    if (q.inStock === 'true' || q.inStock === '1') where.push('stock > 0');
    if (q.shelf) {
      where.push('id IN (SELECT sb.book_id FROM shelf_books sb JOIN shelves s ON s.id = sb.shelf_id WHERE s.slug = ?)');
      params.push(q.shelf);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = (db.prepare(`SELECT COUNT(*) AS c FROM books ${whereSql}`).get(...params) as { c: number }).c;
    const offset = (q.page - 1) * q.limit;
    const rows = db.prepare(`SELECT * FROM books ${whereSql} ORDER BY ${sortClause(q.sort)} LIMIT ? OFFSET ?`)
      .all(...params, q.limit, offset) as Record<string, unknown>[];
    ok(res, {
      items: rows.map(bookView), total, page: q.page, limit: q.limit,
      pages: Math.max(1, Math.ceil(total / q.limit)),
    });
  } catch (err) { next(err); }
});

router.get('/books/:slug', (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDb();
    const book = db.prepare('SELECT * FROM books WHERE slug = ?').get(req.params.slug) as Record<string, unknown> | undefined;
    if (!book) throw new ApiError(404, 'BOOK_NOT_FOUND', 'Book not found.');
    const shelfRows = db.prepare(`
      SELECT s.slug, s.title FROM shelves s JOIN shelf_books sb ON sb.shelf_id = s.id
      WHERE sb.book_id = ? ORDER BY s.display_order
    `).all(book.id) as Record<string, unknown>[];
    const relatedRows = db.prepare(`
      SELECT DISTINCT b.* FROM books b
      JOIN shelf_books sb ON sb.book_id = b.id
      WHERE sb.shelf_id IN (SELECT shelf_id FROM shelf_books WHERE book_id = ?) AND b.id != ?
      ORDER BY b.rating_avg DESC LIMIT 4
    `).all(book.id, book.id) as Record<string, unknown>[];
    ok(res, {
      ...bookView(book),
      shelves: shelfRows.map((s) => ({ slug: s.slug, title: s.title })),
      related: relatedRows.map(bookView),
    });
  } catch (err) { next(err); }
});

router.get('/books/:slug/reviews', (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDb();
    const book = db.prepare('SELECT id FROM books WHERE slug = ?').get(req.params.slug) as { id: number } | undefined;
    if (!book) throw new ApiError(404, 'BOOK_NOT_FOUND', 'Book not found.');
    const rows = db.prepare(`
      SELECT r.*, u.name AS user_name FROM reviews r JOIN users u ON u.id = r.user_id
      WHERE r.book_id = ? ORDER BY r.created_at DESC
    `).all(book.id) as Record<string, unknown>[];
    ok(res, rows.map((r) => ({
      id: r.id, bookId: r.book_id, userId: r.user_id, userName: r.user_name, rating: r.rating,
      title: r.title, body: r.body, isVerifiedPurchase: Boolean(r.is_verified_purchase), createdAt: r.created_at,
    })));
  } catch (err) { next(err); }
});

router.post('/books/:slug/reviews', requireAuth, (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = reviewSchema.parse(req.body);
    const db = getDb();
    const book = db.prepare('SELECT id FROM books WHERE slug = ?').get(req.params.slug) as { id: number } | undefined;
    if (!book) throw new ApiError(404, 'BOOK_NOT_FOUND', 'Book not found.');
    const existing = db.prepare('SELECT id FROM reviews WHERE book_id = ? AND user_id = ?').get(book.id, req.auth!.id);
    if (existing) throw new ApiError(409, 'REVIEW_EXISTS', 'You have already reviewed this book.');
    const purchase = db.prepare(`
      SELECT 1 FROM order_items oi JOIN orders o ON o.id = oi.order_id
      WHERE oi.book_id = ? AND o.user_id = ? LIMIT 1
    `).get(book.id, req.auth!.id);
    const info = db.prepare(`
      INSERT INTO reviews (book_id, user_id, rating, title, body, is_verified_purchase) VALUES (?, ?, ?, ?, ?, ?)
    `).run(book.id, req.auth!.id, body.rating, body.title, body.body, purchase ? 1 : 0);
    recomputeRating(book.id);
    const row = db.prepare(`
      SELECT r.*, u.name AS user_name FROM reviews r JOIN users u ON u.id = r.user_id WHERE r.id = ?
    `).get(Number(info.lastInsertRowid)) as Record<string, unknown>;
    ok(res, {
      id: row.id, bookId: row.book_id, userId: row.user_id, userName: row.user_name, rating: row.rating,
      title: row.title, body: row.body, isVerifiedPurchase: Boolean(row.is_verified_purchase), createdAt: row.created_at,
    }, 201);
  } catch (err) { next(err); }
});

router.delete('/reviews/:id', requireAuth, (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid review id.');
    const db = getDb();
    const review = db.prepare('SELECT * FROM reviews WHERE id = ?').get(id) as { id: number; book_id: number; user_id: number } | undefined;
    if (!review) throw new ApiError(404, 'REVIEW_NOT_FOUND', 'Review not found.');
    if (review.user_id !== req.auth!.id && req.auth!.role !== 'admin') {
      throw new ApiError(403, 'FORBIDDEN', 'You can only delete your own reviews.');
    }
    db.prepare('DELETE FROM reviews WHERE id = ?').run(id);
    recomputeRating(review.book_id);
    ok(res, { deleted: true });
  } catch (err) { next(err); }
});

function shelfView(db: ReturnType<typeof getDb>, shelf: Record<string, unknown>) {
  const rows = db.prepare(`
    SELECT b.* FROM books b JOIN shelf_books sb ON sb.book_id = b.id
    WHERE sb.shelf_id = ? ORDER BY sb.sort_order, b.title
  `).all(shelf.id) as Record<string, unknown>[];
  return {
    id: shelf.id, slug: shelf.slug, title: shelf.title, subtitle: shelf.subtitle,
    description: shelf.description, accentColor: shelf.accent_color, displayOrder: shelf.display_order,
    books: rows.map(bookView),
  };
}

router.get('/shelves', (_req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDb();
    const rows = db.prepare('SELECT * FROM shelves ORDER BY display_order, id').all() as Record<string, unknown>[];
    ok(res, rows.map((s) => shelfView(db, s)));
  } catch (err) { next(err); }
});

router.get('/shelves/:slug', (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDb();
    const shelf = db.prepare('SELECT * FROM shelves WHERE slug = ?').get(req.params.slug) as Record<string, unknown> | undefined;
    if (!shelf) throw new ApiError(404, 'SHELF_NOT_FOUND', 'Shelf not found.');
    ok(res, shelfView(db, shelf));
  } catch (err) { next(err); }
});

router.get('/wishlist', requireAuth, (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDb();
    const rows = db.prepare(`
      SELECT b.* FROM books b JOIN wishlists w ON w.book_id = b.id
      WHERE w.user_id = ? ORDER BY w.created_at DESC
    `).all(req.auth!.id) as Record<string, unknown>[];
    ok(res, rows.map(bookView));
  } catch (err) { next(err); }
});

router.post('/wishlist/:bookId', requireAuth, (req: Request, res: Response, next: NextFunction) => {
  try {
    const bookId = Number(req.params.bookId);
    if (!Number.isInteger(bookId) || bookId <= 0) throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid book id.');
    const db = getDb();
    const book = db.prepare('SELECT id FROM books WHERE id = ?').get(bookId);
    if (!book) throw new ApiError(404, 'BOOK_NOT_FOUND', 'Book not found.');
    db.prepare('INSERT OR IGNORE INTO wishlists (user_id, book_id) VALUES (?, ?)').run(req.auth!.id, bookId);
    ok(res, { saved: true, bookId }, 201);
  } catch (err) { next(err); }
});

router.delete('/wishlist/:bookId', requireAuth, (req: Request, res: Response, next: NextFunction) => {
  try {
    const bookId = Number(req.params.bookId);
    if (!Number.isInteger(bookId) || bookId <= 0) throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid book id.');
    getDb().prepare('DELETE FROM wishlists WHERE user_id = ? AND book_id = ?').run(req.auth!.id, bookId);
    ok(res, { saved: false, bookId });
  } catch (err) { next(err); }
});

export default router;
