/**
 * Payment simulation adapter.
 * V1 supports only `mock_card` — a clearly simulated demo payment.
 * No real card data is accepted, charged, or stored; only a masked reference is kept.
 */
export interface PaymentAdapter {
  method: string;
  label: string;
  charge(amountCents: number): { paymentRef: string; masked: string; simulated: true };
}

export const mockCardPayment: PaymentAdapter = {
  method: 'mock_card',
  label: 'Simulated demo payment (mock card) — no real charge',
  charge(amountCents: number) {
    const ref = `MOCK-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 9000 + 1000)}`;
    return { paymentRef: ref, masked: '•••• •••• •••• 4242 (simulated)', simulated: true as const };
  },
};

export function getPaymentAdapter(method: string): PaymentAdapter {
  if (method === 'mock_card') return mockCardPayment;
  throw new Error(`Unsupported payment method: ${method}`);
}
