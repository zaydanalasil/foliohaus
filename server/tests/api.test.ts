import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';

let app: import('express').Express;
let closeDb: () => void;
let dbPath = '';

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

async function login(email: string, password: string): Promise<string> {
  const res = await request(app).post('/api/auth/login').send({ email, password }).expect(200);
  return res.body.data.token as string;
}

const checkoutBody = (items: { bookId: number; quantity: number }[], extra: Record<string, unknown> = {}) => ({
  items,
  shippingName: 'Test Reader',
  shippingAddress: '1 Test Street',
  shippingCity: 'Kaduna',
  shippingCountry: 'Nigeria',
  shippingMethod: 'Standard',
  paymentMethod: 'mock_card',
  ...extra,
});

beforeAll(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'foliohaus-test-'));
  dbPath = path.join(dir, 'test.db');
  process.env.DB_PATH = dbPath;
  process.env.DATABASE_PATH = dbPath;
  process.env.JWT_SECRET = 'test-secret';
  // Pin admin creds explicitly: app.ts loads dotenv.config, which must not
  // be able to repopulate these from a developer's local server/.env.
  process.env.ADMIN_EMAIL = 'admin@foliohaus.demo';
  process.env.ADMIN_PASSWORD = 'Admin123!';
  const seedModule = await import('../src/db/seed.js');
  const appModule = await import('../src/app.js');
  const dbModule = await import('../src/db/index.js');
  closeDb = dbModule.closeDb;
  seedModule.seed();
  app = appModule.app;
});

afterAll(() => {
  closeDb?.();
  if (dbPath) fs.rmSync(path.dirname(dbPath), { recursive: true, force: true });
});

describe('health & auth', () => {
  it('GET /api/health returns ok', async () => {
    const res = await request(app).get('/api/health').expect(200);
    expect(res.body.data.status).toBe('ok');
  });

  it('rejects wrong password with 401', async () => {
    await request(app).post('/api/auth/login').send({ email: 'reader@foliohaus.demo', password: 'wrong-password' }).expect(401);
  });

  it('cannot self-promote to admin on register', async () => {
    await request(app).post('/api/auth/register')
      .send({ name: 'Sneaky', email: 'sneaky@foliohaus.demo', password: 'Password123!', role: 'admin' })
      .expect(400);
  });

  it('registers a customer and cannot promote via profile update', async () => {
    const res = await request(app).post('/api/auth/register')
      .send({ name: 'Ada Lovelace', email: 'ada@foliohaus.demo', password: 'Password123!' }).expect(201);
    expect(res.body.data.user.role).toBe('customer');
    await request(app).patch('/api/auth/me').set(auth(res.body.data.token)).send({ role: 'admin' }).expect(400);
  });
});

describe('RBAC', () => {
  it('rejects unauthenticated admin access with 401', async () => {
    await request(app).get('/api/admin/stats').expect(401);
  });

  it('rejects customer token on admin routes with 403', async () => {
    const token = await login('reader@foliohaus.demo', 'Reader123!');
    await request(app).get('/api/admin/stats').set(auth(token)).expect(403);
  });

  it('allows admin stats', async () => {
    const token = await login('admin@foliohaus.demo', 'Admin123!');
    const res = await request(app).get('/api/admin/stats').set(auth(token)).expect(200);
    expect(res.body.data.totalBooks).toBe(24);
    expect(res.body.data.lowStockCount).toBeGreaterThanOrEqual(3);
    expect(Array.isArray(res.body.data.trend)).toBe(true);
    expect(res.body.data.trend).toHaveLength(7);
  });
});

describe('catalogue search / filter / pagination', () => {
  it('searches by title', async () => {
    const res = await request(app).get('/api/books?q=Harbor').expect(200);
    expect(res.body.data.items.some((b: { slug: string }) => b.slug === 'the-quiet-harbor')).toBe(true);
  });

  it('filters by genre and in-stock-only, and paginates', async () => {
    const res = await request(app).get('/api/books?genre=History&inStock=true&limit=2&page=1').expect(200);
    expect(res.body.data.total).toBe(2);
    expect(res.body.data.items.every((b: { stock: number }) => b.stock > 0)).toBe(true);
    expect(res.body.data.pages).toBe(1);
  });

  it('multi-genre filter works', async () => {
    const res = await request(app).get('/api/books?genre=Fiction,Essays&limit=100').expect(200);
    expect(res.body.data.items.every((b: { genre: string }) => ['Fiction', 'Essays'].includes(b.genre))).toBe(true);
    expect(res.body.data.total).toBeGreaterThanOrEqual(8);
  });

  it('sorts by price ascending', async () => {
    const res = await request(app).get('/api/books?sort=price-asc&limit=100').expect(200);
    const prices = res.body.data.items.map((b: { priceCents: number }) => b.priceCents);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
  });

  it('404s unknown slugs with the standard error shape', async () => {
    const res = await request(app).get('/api/books/nope-nope').expect(404);
    expect(res.body.error.code).toBe('BOOK_NOT_FOUND');
  });

  it('filters by curated shelf slug', async () => {
    const res = await request(app).get('/api/books?shelf=short-reads-under-220-pages&limit=100').expect(200);
    expect(res.body.data.total).toBeGreaterThanOrEqual(5);
    expect(res.body.data.items.every((b: { pages: number }) => b.pages < 220)).toBe(true);
  });

  it('returns shelves with books', async () => {
    const res = await request(app).get('/api/shelves').expect(200);
    expect(res.body.data).toHaveLength(4);
    expect(res.body.data[0].books.length).toBeGreaterThan(0);
  });
});

describe('promo validation', () => {
  it('computes WELCOME10 discount in cents', async () => {
    const res = await request(app).post('/api/promos/validate').send({ code: 'WELCOME10', subtotalCents: 2000 }).expect(200);
    expect(res.body.data.discountCents).toBe(200);
  });

  it('enforces READER15 minimum subtotal', async () => {
    await request(app).post('/api/promos/validate').send({ code: 'READER15', subtotalCents: 100 }).expect(400);
  });

  it('404s unknown promo codes', async () => {
    const res = await request(app).post('/api/promos/validate').send({ code: 'NOPE', subtotalCents: 1000 }).expect(404);
    expect(res.body.error.code).toBe('PROMO_NOT_FOUND');
  });

  it('FREESHIP flags free shipping with zero discount', async () => {
    const res = await request(app).post('/api/promos/validate').send({ code: 'FREESHIP', subtotalCents: 5000 }).expect(200);
    expect(res.body.data.freeShipping).toBe(true);
    expect(res.body.data.discountCents).toBe(0);
  });
});

describe('atomic checkout & cancellation', () => {
  it('server recomputes prices and totals (client prices ignored/rejected)', async () => {
    const token = await login('reader@foliohaus.demo', 'Reader123!');
    const book = await request(app).get('/api/books/the-quiet-harbor').expect(200);
    const price = book.body.data.priceCents as number;
    const res = await request(app).post('/api/orders').set(auth(token))
      .send(checkoutBody([{ bookId: book.body.data.id, quantity: 1 }], { promoCode: 'WELCOME10' })).expect(201);
    const discount = Math.round(price * 0.1);
    expect(res.body.data.subtotalCents).toBe(price);
    expect(res.body.data.discountCents).toBe(discount);
    expect(res.body.data.shippingCents).toBe(499);
    expect(res.body.data.totalCents).toBe(price - discount + 499);
    expect(res.body.data.orderNumber).toMatch(/^FH-\d{4}-\d{4}$/);
  });

  it('rejects tampered client-supplied prices with 400 and creates no order', async () => {
    const token = await login('reader@foliohaus.demo', 'Reader123!');
    const book = await request(app).get('/api/books/the-quiet-harbor').expect(200);
    const before = book.body.data.stock as number;
    // Line-level tampered price
    let res = await request(app).post('/api/orders').set(auth(token))
      .send(checkoutBody([{ bookId: book.body.data.id, quantity: 1, priceCents: 1 } as never]));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    // Top-level tampered total
    res = await request(app).post('/api/orders').set(auth(token))
      .send(checkoutBody([{ bookId: book.body.data.id, quantity: 1 }], { totalCents: 1 }));
    expect(res.status).toBe(400);
    const after = await request(app).get('/api/books/the-quiet-harbor').expect(200);
    expect(after.body.data.stock).toBe(before);
  });

  it('prevents overselling the last copies (409, stock unchanged)', async () => {
    const token = await login('reader@foliohaus.demo', 'Reader123!');
    const book = await request(app).get('/api/books/small-tools-deep-work').expect(200);
    expect(book.body.data.stock).toBe(4);
    const res = await request(app).post('/api/orders').set(auth(token))
      .send(checkoutBody([{ bookId: book.body.data.id, quantity: 5 }])).expect(409);
    expect(res.body.error.code).toBe('INSUFFICIENT_STOCK');
    const after = await request(app).get('/api/books/small-tools-deep-work').expect(200);
    expect(after.body.data.stock).toBe(4);
  });

  it('buys the last copy then blocks the next buyer', async () => {
    const token = await login('reader@foliohaus.demo', 'Reader123!');
    const book = await request(app).get('/api/books/small-tools-deep-work').expect(200);
    await request(app).post('/api/orders').set(auth(token))
      .send(checkoutBody([{ bookId: book.body.data.id, quantity: 4 }])).expect(201);
    const res = await request(app).post('/api/orders').set(auth(token))
      .send(checkoutBody([{ bookId: book.body.data.id, quantity: 1 }])).expect(409);
    expect(res.body.error.code).toBe('INSUFFICIENT_STOCK');
  });

  it('rolls back the whole order when one line fails', async () => {
    const token = await login('reader@foliohaus.demo', 'Reader123!');
    const good = await request(app).get('/api/books/notes-on-a-small-life').expect(200);
    const before = good.body.data.stock as number;
    const soldOut = await request(app).get('/api/books/1974-the-year-the-lights-flickered').expect(200);
    await request(app).post('/api/orders').set(auth(token))
      .send(checkoutBody([
        { bookId: good.body.data.id, quantity: 1 },
        { bookId: soldOut.body.data.id, quantity: 1 },
      ])).expect(409);
    const after = await request(app).get('/api/books/notes-on-a-small-life').expect(200);
    expect(after.body.data.stock).toBe(before);
  });

  it('cancel restores stock atomically', async () => {
    const token = await login('reader@foliohaus.demo', 'Reader123!');
    const book = await request(app).get('/api/books/eating-by-season').expect(200);
    const before = book.body.data.stock as number;
    const order = await request(app).post('/api/orders').set(auth(token))
      .send(checkoutBody([{ bookId: book.body.data.id, quantity: 2 }])).expect(201);
    const mid = await request(app).get('/api/books/eating-by-season').expect(200);
    expect(mid.body.data.stock).toBe(before - 2);
    await request(app).post(`/api/orders/${order.body.data.orderNumber}/cancel`).set(auth(token)).expect(200);
    const after = await request(app).get('/api/books/eating-by-season').expect(200);
    expect(after.body.data.stock).toBe(before);
    // Second cancel must fail.
    await request(app).post(`/api/orders/${order.body.data.orderNumber}/cancel`).set(auth(token)).expect(409);
  });

  it('requires auth for checkout', async () => {
    await request(app).post('/api/orders').send(checkoutBody([{ bookId: 1, quantity: 1 }])).expect(401);
  });
});

describe('reviews & wishlist', () => {
  it('posts a review, rejects duplicates, and deletes own review', async () => {
    const reg = await request(app).post('/api/auth/register')
      .send({ name: 'Reviewer', email: 'reviewer@foliohaus.demo', password: 'Password123!' }).expect(201);
    const token = reg.body.data.token;
    const res = await request(app).post('/api/books/the-quiet-harbor/reviews').set(auth(token))
      .send({ rating: 5, title: 'Lovely', body: 'A gentle, perfect rainy-day novel.' }).expect(201);
    await request(app).post('/api/books/the-quiet-harbor/reviews').set(auth(token))
      .send({ rating: 4, title: 'Again', body: 'Second review attempt.' }).expect(409);
    await request(app).delete(`/api/reviews/${res.body.data.id}`).set(auth(token)).expect(200);
  });

  it('wishlist add/list/delete works', async () => {
    const token = await login('reader@foliohaus.demo', 'Reader123!');
    const book = await request(app).get('/api/books/the-quiet-harbor').expect(200);
    await request(app).post(`/api/wishlist/${book.body.data.id}`).set(auth(token)).expect(201);
    const list = await request(app).get('/api/wishlist').set(auth(token)).expect(200);
    expect(list.body.data.some((b: { slug: string }) => b.slug === 'the-quiet-harbor')).toBe(true);
    await request(app).delete(`/api/wishlist/${book.body.data.id}`).set(auth(token)).expect(200);
  });
});

describe('admin fulfillment & exports', () => {
  it('transitions order status with tracking and rejects illegal jumps', async () => {
    const adminToken = await login('admin@foliohaus.demo', 'Admin123!');
    const readerToken = await login('reader@foliohaus.demo', 'Reader123!');
    const book = await request(app).get('/api/books/the-quiet-harbor').expect(200);
    const order = await request(app).post('/api/orders').set(auth(readerToken))
      .send(checkoutBody([{ bookId: book.body.data.id, quantity: 1 }])).expect(201);
    const id = order.body.data.id;
    await request(app).patch(`/api/admin/orders/${id}/status`).set(auth(adminToken))
      .send({ status: 'delivered' }).expect(409);
    const shipped = await request(app).patch(`/api/admin/orders/${id}/status`).set(auth(adminToken))
      .send({ status: 'processing' }).expect(200);
    expect(shipped.body.data.status).toBe('processing');
    const withTracking = await request(app).patch(`/api/admin/orders/${id}/status`).set(auth(adminToken))
      .send({ status: 'shipped', trackingNumber: 'TRK-TEST-1' }).expect(200);
    expect(withTracking.body.data.trackingNumber).toBe('TRK-TEST-1');
  });

  it('exports orders and low-stock CSVs', async () => {
    const adminToken = await login('admin@foliohaus.demo', 'Admin123!');
    const orders = await request(app).get('/api/admin/export/orders.csv').set(auth(adminToken)).expect(200);
    expect(orders.headers['content-type']).toContain('text/csv');
    expect(orders.text).toContain('order_number');
    const low = await request(app).get('/api/admin/export/low-stock.csv').set(auth(adminToken)).expect(200);
    expect(low.text).toContain('1974');
  });

  it('admin can create a book and a promo', async () => {
    const adminToken = await login('admin@foliohaus.demo', 'Admin123!');
    const book = await request(app).post('/api/admin/books').set(auth(adminToken)).send({
      isbn: '978-1-76001-999-9', title: 'Test Title for Admin', author: 'Test Author',
      genre: 'Fiction', format: 'Paperback', mood: 'Warm', publisher: 'Test House',
      publicationYear: 2025, pages: 200, priceCents: 1200, stock: 6,
      description: 'A test book.', sampleExcerpt: 'Para one.\n\nPara two.', coverTheme: 'linen', isFeatured: false,
    }).expect(201);
    expect(book.body.data.slug).toBe('test-title-for-admin');
    const promo = await request(app).post('/api/admin/promos').set(auth(adminToken)).send({
      code: 'TEST5', type: 'percent', value: 5, minSubtotalCents: 0, isActive: true,
    }).expect(201);
    expect(promo.body.data.code).toBe('TEST5');
  });
});
