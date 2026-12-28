import { getDb } from '../db/index.js';
import { ApiError } from '../lib.js';

export type PromoRow = {
  id: number; code: string; type: string; value: number; min_subtotal_cents: number;
  max_uses: number | null; used_count: number; expires_at: string | null; is_active: number;
};

export type PromoResult = {
  code: string; type: string; discountCents: number; freeShipping: boolean;
  subtotalCents: number; message: string;
};

export function findPromo(code: string): PromoRow | undefined {
  return getDb().prepare('SELECT * FROM promos WHERE code = ?').get(code.toUpperCase()) as PromoRow | undefined;
}

export function assertPromoUsable(promo: PromoRow, subtotalCents: number): void {
  if (!promo.is_active) throw new ApiError(400, 'PROMO_INACTIVE', `Promo code ${promo.code} is no longer active.`);
  if (promo.expires_at && new Date(promo.expires_at).getTime() < Date.now()) {
    throw new ApiError(400, 'PROMO_EXPIRED', `Promo code ${promo.code} has expired.`);
  }
  if (promo.max_uses !== null && promo.used_count >= promo.max_uses) {
    throw new ApiError(400, 'PROMO_LIMIT', `Promo code ${promo.code} has reached its usage limit.`);
  }
  if (subtotalCents < promo.min_subtotal_cents) {
    throw new ApiError(400, 'PROMO_MIN_NOT_MET',
      `Promo ${promo.code} needs a subtotal of at least $${(promo.min_subtotal_cents / 100).toFixed(2)}.`);
  }
}

export function computePromo(promo: PromoRow, subtotalCents: number): PromoResult {
  assertPromoUsable(promo, subtotalCents);
  const freeShipping = promo.code === 'FREESHIP';
  let discountCents = 0;
  if (promo.type === 'percent') discountCents = Math.round((subtotalCents * promo.value) / 100);
  else if (!freeShipping) discountCents = promo.value;
  discountCents = Math.min(discountCents, subtotalCents);
  return {
    code: promo.code, type: promo.type, discountCents, freeShipping, subtotalCents,
    message: freeShipping
      ? `${promo.code} applied: free shipping.`
      : `${promo.code} applied: $${(discountCents / 100).toFixed(2)} off.`,
  };
}

export function validatePromo(code: string, subtotalCents: number): PromoResult {
  const promo = findPromo(code);
  if (!promo) throw new ApiError(404, 'PROMO_NOT_FOUND', 'That promo code was not found.');
  return computePromo(promo, subtotalCents);
}
