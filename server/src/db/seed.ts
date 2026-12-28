import bcrypt from 'bcryptjs';
import { getDb } from './index.js';
import { SEED_BOOKS, SEED_PROMOS, SEED_REVIEWS, SEED_SHELF_BOOKS, SEED_SHELVES } from './seedData.js';

const BCRYPT_COST = 12;

function adminCredentials(): { email: string; password: string } {
  const email = (process.env.ADMIN_EMAIL || 'admin@foliohaus.demo').toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (password) return { email, password };
  if (process.env.NODE_ENV === 'production') {
    throw new Error('ADMIN_PASSWORD environment variable is required in production.');
  }
  return { email, password: 'Admin123!' };
}

export function seed(): void {
  const db = getDb();
  const admin = adminCredentials();
  const insertUser = db.prepare(
    'INSERT OR IGNORE INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
  );
  insertUser.run('FolioHaus Admin', admin.email, bcrypt.hashSync(admin.password, BCRYPT_COST), 'admin');
  insertUser.run(
    'Demo Reader',
    'reader@foliohaus.demo',
    bcrypt.hashSync(process.env.DEMO_READER_PASSWORD || 'Reader123!', BCRYPT_COST),
    'customer',
  );

  const insertBook = db.prepare(`
    INSERT OR IGNORE INTO books
      (slug, isbn, title, author, genre, format, mood, publisher, publication_year, pages,
       price_cents, stock, description, sample_excerpt, cover_theme, rating_avg, rating_count, is_featured)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertManyBooks = db.transaction((books: typeof SEED_BOOKS) => {
    for (const b of books) {
      insertBook.run(
        b.slug, b.isbn, b.title, b.author, b.genre, b.format, b.mood, b.publisher, b.year,
        b.pages, b.priceCents, b.stock, b.description, b.sampleExcerpt, b.coverTheme,
        b.ratingAvg, b.ratingCount, b.isFeatured,
      );
    }
  });
  insertManyBooks(SEED_BOOKS);

  const insertShelf = db.prepare(
    'INSERT OR IGNORE INTO shelves (slug, title, subtitle, description, accent_color, display_order) VALUES (?, ?, ?, ?, ?, ?)',
  );
  for (const s of SEED_SHELVES) insertShelf.run(s.slug, s.title, s.subtitle, s.description, s.accentColor, s.displayOrder);

  const insertShelfBook = db.prepare('INSERT OR IGNORE INTO shelf_books (shelf_id, book_id, sort_order) VALUES (?, ?, ?)');
  const assignShelfBooks = db.transaction(() => {
    for (const [shelfSlug, bookSlugs] of Object.entries(SEED_SHELF_BOOKS)) {
      const shelf = db.prepare('SELECT id FROM shelves WHERE slug = ?').get(shelfSlug) as { id: number } | undefined;
      if (!shelf) continue;
      bookSlugs.forEach((bookSlug, index) => {
        const book = db.prepare('SELECT id FROM books WHERE slug = ?').get(bookSlug) as { id: number } | undefined;
        if (book) insertShelfBook.run(shelf.id, book.id, index);
      });
    }
  });
  assignShelfBooks();

  const insertPromo = db.prepare(
    'INSERT OR IGNORE INTO promos (code, type, value, min_subtotal_cents, max_uses, expires_at, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)',
  );
  for (const p of SEED_PROMOS) insertPromo.run(p.code, p.type, p.value, p.minSubtotalCents, p.maxUses, p.expiresAt);

  const findUser = db.prepare('SELECT id FROM users WHERE email = ?');
  const findBook = db.prepare('SELECT id FROM books WHERE slug = ?');
  const insertReview = db.prepare(`
    INSERT OR IGNORE INTO reviews (book_id, user_id, rating, title, body, is_verified_purchase)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const insertReviews = db.transaction(() => {
    for (const r of SEED_REVIEWS) {
      const user = findUser.get(r.userEmail) as { id: number } | undefined;
      const book = findBook.get(r.bookSlug) as { id: number } | undefined;
      if (user && book) insertReview.run(book.id, user.id, r.rating, r.title, r.body, r.verified);
    }
  });
  insertReviews();

  // Recompute rating aggregates for books that have seeded reviews.
  db.prepare(`
    UPDATE books SET
      rating_count = (SELECT COUNT(*) FROM reviews WHERE reviews.book_id = books.id),
      rating_avg = COALESCE((SELECT AVG(rating) FROM reviews WHERE reviews.book_id = books.id), rating_avg)
    WHERE EXISTS (SELECT 1 FROM reviews WHERE reviews.book_id = books.id)
  `).run();

  seedSampleOrders(db);
}

function seedSampleOrders(db: ReturnType<typeof getDb>): void {
  const reader = db.prepare('SELECT id FROM users WHERE email = ?').get('reader@foliohaus.demo') as { id: number } | undefined;
  if (!reader) return;
  const insertOrder = db.prepare(`
    INSERT OR IGNORE INTO orders
      (order_number, user_id, status, subtotal_cents, discount_cents, shipping_cents, tax_cents, total_cents,
       promo_code, shipping_name, shipping_address, shipping_city, shipping_country, shipping_method, tracking_number, payment_ref)
    VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertItem = db.prepare(`
    INSERT INTO order_items (order_id, book_id, title_snapshot, author_snapshot, unit_price_cents_snapshot, quantity)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const samples = [
    { number: 'FH-2026-9001', status: 'cancelled', slugs: ['the-quiet-harbor'], promo: null as string | null, shipping: 499, method: 'Standard', tracking: null as string | null, daysAgo: 0 },
    { number: 'FH-2026-9002', status: 'processing', slugs: ['systems-and-craft', 'notes-on-a-small-life'], promo: 'WELCOME10', shipping: 499, method: 'Standard', tracking: null as string | null, daysAgo: 2 },
    { number: 'FH-2026-9003', status: 'shipped', slugs: ['the-night-orchard'], promo: null, shipping: 999, method: 'Express', tracking: 'FH-TRK-2026-0042', daysAgo: 5 },
    { number: 'FH-2026-9004', status: 'delivered', slugs: ['cooking-for-one-graciously', 'modern-history-worth-keeping'], promo: 'READER15', shipping: 0, method: 'Local Pickup', tracking: 'FH-TRK-2026-0017', daysAgo: 12 },
  ];
  const seedOne = db.transaction((s: (typeof samples)[number]) => {
    const books = s.slugs
      .map((slug) => db.prepare('SELECT * FROM books WHERE slug = ?').get(slug) as Record<string, unknown> | undefined)
      .filter(Boolean) as Record<string, unknown>[];
    if (!books.length) return;
    const subtotal = books.reduce((sum, b) => sum + (b.price_cents as number), 0);
    let discount = 0;
    if (s.promo === 'WELCOME10') discount = Math.round(subtotal * 0.1);
    if (s.promo === 'READER15') discount = Math.round(subtotal * 0.15);
    const total = subtotal - discount + s.shipping;
    const created = new Date(Date.now() - s.daysAgo * 86400000).toISOString().replace('T', ' ').slice(0, 19);
    const info = insertOrder.run(
      s.number, reader.id, s.status, subtotal, discount, s.shipping, total, s.promo,
      'Demo Reader', '14 Lantern Lane', 'Kaduna', 'Nigeria', s.method, s.tracking, 'MOCK-SEED-0001',
    );
    if (info.changes === 0) return;
    const orderId = Number(info.lastInsertRowid);
    db.prepare('UPDATE orders SET created_at = ? WHERE id = ?').run(created, orderId);
    for (const b of books) {
      insertItem.run(orderId, b.id, b.title, b.author, b.price_cents, 1);
    }
  });
  for (const s of samples) seedOne(s);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  seed();
  console.log('[foliohaus] Seed complete (idempotent).');
  console.log('[foliohaus] Admin (local dev fallback): admin@foliohaus.demo / Admin123!');
  console.log('[foliohaus] Demo reader: reader@foliohaus.demo / Reader123!');
}
