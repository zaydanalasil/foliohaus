import { formatPrice } from '../lib/cartMath';
import type { Order } from '../types';

const STATUS_LABEL: Record<string, string> = {
  pending: 'Pending', processing: 'Processing', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled',
};

export function Receipt({ order }: { order: Order }) {
  return (
    <section className="receipt print-receipt" aria-label={`Receipt for order ${order.orderNumber}`}>
      <div className="receipt-head">
        <div>
          <p className="brand-name">Folio<span className="brand-accent">Haus</span></p>
          <p className="muted small">Curated shelves. Zero algorithmic noise.</p>
        </div>
        <div className="receipt-meta">
          <p className="mono">Order {order.orderNumber}</p>
          <p className="muted small">{new Date(order.createdAt).toLocaleString()}</p>
          <p className="muted small">Status: {STATUS_LABEL[order.status] ?? order.status}</p>
        </div>
      </div>
      <p className="small">
        Ship to: {order.shippingName}, {order.shippingAddress}, {order.shippingCity}, {order.shippingCountry} ({order.shippingMethod})
        {order.trackingNumber && <> · Tracking: <span className="mono">{order.trackingNumber}</span></>}
      </p>
      <table className="receipt-table">
        <thead>
          <tr><th>Title</th><th>Author</th><th>Qty</th><th>Unit</th><th>Line total</th></tr>
        </thead>
        <tbody>
          {order.items.map((i) => (
            <tr key={i.id}>
              <td>{i.title}</td><td>{i.author}</td><td>{i.quantity}</td>
              <td className="mono">{formatPrice(i.unitPriceCents)}</td>
              <td className="mono">{formatPrice(i.unitPriceCents * i.quantity)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="totals receipt-totals">
        <div><dt>Subtotal</dt><dd>{formatPrice(order.subtotalCents)}</dd></div>
        {order.discountCents > 0 && <div><dt>Discount{order.promoCode ? ` (${order.promoCode})` : ''}</dt><dd>−{formatPrice(order.discountCents)}</dd></div>}
        <div><dt>Shipping</dt><dd>{formatPrice(order.shippingCents)}</dd></div>
        <div><dt>Tax</dt><dd>Included</dd></div>
        <div className="totals-grand"><dt>Total</dt><dd>{formatPrice(order.totalCents)}</dd></div>
      </dl>
      <p className="muted small">Payment: {order.paymentRef ?? '—'} (simulated demo reference). Thank you for reading with us.</p>
    </section>
  );
}
