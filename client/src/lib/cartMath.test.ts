import { describe, expect, it } from 'vitest';
import { capQuantity, computeTotals, shippingCostCents, subtotalCents } from './cartMath';

describe('cart math', () => {
  it('computes subtotal in integer cents, ignoring saved-for-later lines', () => {
    const items = [
      { bookId: 1, quantity: 2, priceCents: 1699 },
      { bookId: 2, quantity: 1, priceCents: 4999 },
      { bookId: 3, quantity: 5, priceCents: 1000, saved: true },
    ];
    expect(subtotalCents(items)).toBe(2 * 1699 + 4999);
  });

  it('applies promo discounts capped at the subtotal', () => {
    const items = [{ bookId: 1, quantity: 1, priceCents: 1000 }];
    const totals = computeTotals(items, { code: 'X', discountCents: 99999, freeShipping: false }, 'Standard');
    expect(totals.discountCents).toBe(1000);
    expect(totals.totalCents).toBe(499);
  });

  it('FREESHIP zeroes shipping but not the subtotal', () => {
    const items = [{ bookId: 1, quantity: 1, priceCents: 2000 }];
    const totals = computeTotals(items, { code: 'FREESHIP', discountCents: 0, freeShipping: true }, 'Express');
    expect(totals.shippingCents).toBe(0);
    expect(totals.totalCents).toBe(2000);
  });

  it('computes a full order total in integer cents', () => {
    const items = [
      { bookId: 1, quantity: 2, priceCents: 1699 },
      { bookId: 2, quantity: 1, priceCents: 4999 },
    ];
    const subtotal = 2 * 1699 + 4999; // 8397
    const totals = computeTotals(items, { code: 'WELCOME10', discountCents: Math.round(subtotal * 0.1), freeShipping: false }, 'Standard');
    expect(totals.subtotalCents).toBe(8397);
    expect(totals.discountCents).toBe(840);
    expect(totals.shippingCents).toBe(499);
    expect(totals.taxCents).toBe(0);
    expect(totals.totalCents).toBe(8397 - 840 + 499);
  });

  it('shipping tiers: Standard 499, Express 999, Local Pickup 0', () => {
    expect(shippingCostCents('Standard')).toBe(499);
    expect(shippingCostCents('Express')).toBe(999);
    expect(shippingCostCents('Local Pickup')).toBe(0);
  });
});

describe('stock capping', () => {
  it('caps quantity at stock', () => {
    expect(capQuantity(10, 3)).toBe(3);
    expect(capQuantity(2, 5)).toBe(2);
  });
  it('returns 0 for non-finite inputs', () => {
    expect(capQuantity(Number.NaN, 5)).toBe(0);
    expect(capQuantity(1, Number.NaN)).toBe(0);
  });
  it('returns 0 when out of stock and never below 1 otherwise', () => {
    expect(capQuantity(1, 0)).toBe(0);
    expect(capQuantity(0, 5)).toBe(1);
  });
});
