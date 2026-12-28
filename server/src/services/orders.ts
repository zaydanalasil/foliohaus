import { getDb } from '../db/index.js';
import { ApiError, shippingCostCents } from '../lib.js';
import { computePromo, findPromo } from './promo.js';
import { getPaymentAdapter } from './payments.js';

export type CheckoutInput = {
  items: { bookId: number; quantity: number }[];
  shippingName: string; shippingAddress: string; shippingCity: string; shippingCountry: string;
  shippingMethod: string; promoCode?: string; paymentMethod: string;
};

function nextOrderNumber(): string {
  const db = getDb();
  const row = db.prepare('SELECT COUNT(*) AS c FROM orders').get() as { c: number };
  const year = new Date().getFullYear();
  return `FH-${year}-${String(row.c + 1).padStart(4, '0')}`;
}

export function orderDetail(orderNumber: string) {
  const db = getDb();
  const order = db.prepare('SELECT * FROM orders WHERE order_number = ?').get(orderNumber) as Record<string, unknown> | undefined;
  if (!order) return null;
  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id').all(order.id) as Record<string, unknown>[];
  const user = db.prepare('SELECT email, name FROM users WHERE id = ?').get(order.user_id) as { email: string; name: string } | undefined;
  return {
    id: order.id, orderNumber: order.order_number, userId: order.user_id,
    userEmail: user?.email, userName: user?.name,
    status: order.status, subtotalCents: order.subtotal_cents, discountCents: order.discount_cents,
    shippingCents: order.shipping_cents, taxCents: order.tax_cents, totalCents: order.total_cents,
    promoCode: order.promo_code, shippingName: order.shipping_name, shippingAddress: order.shipping_address,
    shippingCity: order.shipping_city, shippingCountry: order.shipping_country, shippingMethod: order.shipping_method,
    trackingNumber: order.tracking_number, paymentRef: order.payment_ref,
    createdAt: order.created_at, updatedAt: order.updated_at,
    items: items.map((i) => ({
      id: i.id, bookId: i.book_id, title: i.title_snapshot, author: i.author_snapshot,
      unitPriceCents: i.unit_price_cents_snapshot, quantity: i.quantity,
    })),
  };
}

export function checkout(userId: number, input: CheckoutInput) {
  const db = getDb();
  const run = db.transaction(() => {
    // Merge duplicate lines first so stock checks see the true quantity.
    const merged = new Map<number, number>();
    for (const item of input.items) merged.set(item.bookId, (merged.get(item.bookId) ?? 0) + item.quantity);

    type Line = { bookId: number; title: string; author: string; unitPriceCents: number; quantity: number };
    const lines: Line[] = [];
    let subtotalCents = 0;
    for (const [bookId, quantity] of merged) {
      const book = db.prepare('SELECT id, title, author, price_cents, stock FROM books WHERE id = ?').get(bookId) as
        { id: number; title: string; author: string; price_cents: number; stock: number } | undefined;
      if (!book) throw new ApiError(404, 'BOOK_NOT_FOUND', `Book #${bookId} was not found.`, { bookId });
      const result = db.prepare('UPDATE books SET stock = stock - ?, updated_at = datetime(\'now\') WHERE id = ? AND stock >= ?')
        .run(quantity, bookId, quantity);
      if (result.changes !== 1) {
        throw new ApiError(409, 'INSUFFICIENT_STOCK',
          book.stock === 0 ? `"${book.title}" is out of stock.` : `Only ${book.stock} cop${book.stock === 1 ? 'y' : 'ies'} of "${book.title}" in stock — requested ${quantity}.`,
          { bookId, title: book.title, available: book.stock, requested: quantity });
      }
      lines.push({ bookId, title: book.title, author: book.author, unitPriceCents: book.price_cents, quantity });
      subtotalCents += book.price_cents * quantity;
    }

    let discountCents = 0;
    let freeShipping = false;
    if (input.promoCode) {
      const promo = findPromo(input.promoCode);
      if (!promo) throw new ApiError(404, 'PROMO_NOT_FOUND', 'That promo code was not found.');
      const computed = computePromo(promo, subtotalCents);
      discountCents = computed.discountCents;
      freeShipping = computed.freeShipping;
    }

    const shippingCents = freeShipping ? 0 : shippingCostCents(input.shippingMethod);
    const taxCents = 0; // FolioHaus demo prices are tax-inclusive; totals stay integer-cents exact.
    const totalCents = subtotalCents - discountCents + shippingCents + taxCents;

    const payment = getPaymentAdapter(input.paymentMethod).charge(totalCents);

    let orderNumber = nextOrderNumber();
    let info = db.prepare(`
      INSERT INTO orders
        (order_number, user_id, status, subtotal_cents, discount_cents, shipping_cents, tax_cents, total_cents,
         promo_code, shipping_name, shipping_address, shipping_city, shipping_country, shipping_method, payment_ref)
      VALUES (?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      orderNumber, userId, subtotalCents, discountCents, shippingCents, taxCents, totalCents,
      input.promoCode?.toUpperCase() ?? null, input.shippingName, input.shippingAddress,
      input.shippingCity, input.shippingCountry, input.shippingMethod, payment.paymentRef,
    );
    if (info.changes !== 1) throw new ApiError(500, 'ORDER_FAILED', 'Could not create the order.');
    const orderId = Number(info.lastInsertRowid);

    const insertItem = db.prepare(`
      INSERT INTO order_items (order_id, book_id, title_snapshot, author_snapshot, unit_price_cents_snapshot, quantity)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const line of lines) insertItem.run(orderId, line.bookId, line.title, line.author, line.unitPriceCents, line.quantity);

    if (input.promoCode) {
      db.prepare('UPDATE promos SET used_count = used_count + 1 WHERE code = ?').run(input.promoCode.toUpperCase());
    }
    return orderNumber;
  });
  const orderNumber = run();
  return orderDetail(orderNumber)!;
}

export function cancelOrder(orderNumber: string): void {
  const db = getDb();
  const run = db.transaction(() => {
    const order = db.prepare('SELECT * FROM orders WHERE order_number = ?').get(orderNumber) as
      { id: number; status: string; promo_code: string | null } | undefined;
    if (!order) throw new ApiError(404, 'ORDER_NOT_FOUND', 'Order not found.');
    if (order.status !== 'pending' && order.status !== 'processing') {
      throw new ApiError(409, 'ORDER_NOT_CANCELABLE', `An order in "${order.status}" status cannot be cancelled.`);
    }
    const items = db.prepare('SELECT book_id, quantity FROM order_items WHERE order_id = ?').all(order.id) as { book_id: number; quantity: number }[];
    for (const item of items) {
      db.prepare('UPDATE books SET stock = stock + ?, updated_at = datetime(\'now\') WHERE id = ?').run(item.quantity, item.book_id);
    }
    if (order.promo_code) {
      db.prepare('UPDATE promos SET used_count = MAX(used_count - 1, 0) WHERE code = ?').run(order.promo_code);
    }
    db.prepare('UPDATE orders SET status = \'cancelled\', updated_at = datetime(\'now\') WHERE id = ?').run(order.id);
  });
  run();
}

