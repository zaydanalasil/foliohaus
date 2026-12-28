export interface CartLineInput {
  bookId: number;
  quantity: number;
  priceCents: number;
  stock?: number;
  saved?: boolean;
}

export interface PromoPreview {
  code: string;
  type?: string;
  discountCents: number;
  freeShipping: boolean;
}

export interface CartTotals {
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  taxCents: number;
  totalCents: number;
}

export const SHIPPING_METHODS = ['Standard', 'Express', 'Local Pickup'] as const;
export type ShippingMethod = (typeof SHIPPING_METHODS)[number];

export function shippingCostCents(method: string): number {
  if (method === 'Express') return 999;
  if (method === 'Local Pickup') return 0;
  return 499;
}

/** Cap a requested quantity to available stock. Never returns more than stock, never below 0. */
export function capQuantity(requested: number, stock: number): number {
  if (!Number.isFinite(requested) || !Number.isFinite(stock)) return 0;
  if (stock <= 0) return 0;
  return Math.max(1, Math.min(Math.floor(requested), Math.floor(stock)));
}

export function activeLines<T extends CartLineInput>(items: T[]): T[] {
  return items.filter((i) => !i.saved);
}

export function subtotalCents(items: CartLineInput[]): number {
  return activeLines(items).reduce((sum, i) => sum + i.priceCents * i.quantity, 0);
}

export function computeTotals(
  items: CartLineInput[],
  promo: PromoPreview | null,
  shippingMethod: string,
): CartTotals {
  const subtotal = subtotalCents(items);
  const discount = promo ? Math.min(Math.max(0, promo.discountCents), subtotal) : 0;
  const shipping = promo?.freeShipping ? 0 : shippingCostCents(shippingMethod);
  const tax = 0; // tax-inclusive demo pricing, consistent with the server
  return {
    subtotalCents: subtotal,
    discountCents: discount,
    shippingCents: shipping,
    taxCents: tax,
    totalCents: subtotal - discount + shipping + tax,
  };
}

export function formatPrice(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}
