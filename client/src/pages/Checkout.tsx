import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CreditCard, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { api, ApiClientError } from '../lib/api';
import { formatPrice, SHIPPING_METHODS, type ShippingMethod } from '../lib/cartMath';
import { EmptyState } from '../components/shared';
import type { Order } from '../types';

export function CheckoutPage() {
  const cart = useCart();
  const { user, ready } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    shippingName: '', shippingAddress: '', shippingCity: '', shippingCountry: 'Nigeria',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [placed, setPlaced] = useState<Order | null>(null);

  const active = cart.items.filter((i) => !i.saved);

  useEffect(() => {
    if (ready && !user && !placed) {
      navigate('/login?from=/checkout', { replace: true });
    }
  }, [ready, user, placed, navigate]);

  useEffect(() => {
    if (user && !form.shippingName) {
      setForm((f) => ({ ...f, shippingName: user.name }));
    }
  }, [user, form.shippingName]);

  async function placeOrder(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const order = await api<Order>('/orders', {
        body: {
          items: active.map((i) => ({ bookId: i.bookId, quantity: i.quantity })),
          shippingName: form.shippingName,
          shippingAddress: form.shippingAddress,
          shippingCity: form.shippingCity,
          shippingCountry: form.shippingCountry,
          shippingMethod: cart.shippingMethod,
          promoCode: cart.promo?.code,
          paymentMethod: 'mock_card',
        },
      });
      setPlaced(order);
      cart.clear();
    } catch (err) {
      if (err instanceof ApiClientError) {
        const details = err.details as { title?: string; available?: number } | undefined;
        setError(details?.title
          ? `${err.message} (${details.available ?? 0} available)`
          : err.message);
      } else {
        setError('Checkout failed. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  }

  if (placed) {
    return (
      <main className="container section narrow">
        <div className="card confirmation">
          <ShieldCheck size={40} className="success-icon" aria-hidden="true" />
          <h1>Order placed — thank you</h1>
          <p>
            Order <span className="mono">{placed.orderNumber}</span> is confirmed and being prepared.
            Payment reference <span className="mono">{placed.paymentRef}</span> (simulated demo payment — no real charge was made).
          </p>
          <dl className="totals">
            <div><dt>Total paid (simulated)</dt><dd>{formatPrice(placed.totalCents)}</dd></div>
            <div><dt>Status</dt><dd className="capitalize">{placed.status}</dd></div>
          </dl>
          <Link to={`/orders/${placed.orderNumber}/receipt`} className="btn btn-primary">View printable receipt</Link>
          <Link to="/account" className="btn btn-secondary">Track your order</Link>
        </div>
      </main>
    );
  }

  if (!ready || !user) {
    return <main className="container section"><p className="muted">Checking your session…</p></main>;
  }

  if (active.length === 0) {
    return (
      <main className="container section">
        <EmptyState
          title="Nothing to check out"
          body="Your cart is empty. Add a book first — the shelves are waiting."
          action={<Link to="/books" className="btn btn-primary">Browse books</Link>}
        />
      </main>
    );
  }

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  return (
    <main className="container section">
      <h1>Checkout</h1>
      <div className="cart-layout">
        <form className="card checkout-form" onSubmit={placeOrder} noValidate={false}>
          <h2>Shipping details</h2>
          {error && <p className="form-error" role="alert">{error}</p>}
          <label className="field">
            <span>Full name</span>
            <input value={form.shippingName} onChange={set('shippingName')} required autoComplete="name" />
          </label>
          <label className="field">
            <span>Street address</span>
            <input value={form.shippingAddress} onChange={set('shippingAddress')} required autoComplete="street-address" />
          </label>
          <div className="two-col">
            <label className="field">
              <span>City</span>
              <input value={form.shippingCity} onChange={set('shippingCity')} required autoComplete="address-level2" />
            </label>
            <label className="field">
              <span>Country</span>
              <input value={form.shippingCountry} onChange={set('shippingCountry')} required autoComplete="country-name" />
            </label>
          </div>
          <label className="field">
            <span>Shipping method</span>
            <select
              value={cart.shippingMethod}
              onChange={(e) => cart.setShippingMethod(e.target.value as ShippingMethod)}
            >
              {SHIPPING_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>

          <div className="payment-box" role="note">
            <p><CreditCard size={17} aria-hidden="true" /> <strong>Simulated demo payment (mock card)</strong></p>
            <p className="muted small">
              FolioHaus V1 never processes real cards. This checkout places a real order against real
              stock and records only a masked demo reference (•••• 4242). No card number is collected.
            </p>
          </div>

          <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={busy}>
            {busy ? 'Placing order…' : `Place order · ${formatPrice(cart.totals.totalCents)}`}
          </button>
          <p className="muted small center">By placing this order you agree to our demo terms. All totals are recomputed server-side.</p>
        </form>

        <aside className="card summary-card" aria-label="Order summary">
          <h2>Order summary</h2>
          <ul className="summary-items">
            {active.map((i) => (
              <li key={i.bookId}>
                <span>{i.title} <span className="muted">× {i.quantity}</span></span>
                <span className="mono">{formatPrice(i.priceCents * i.quantity)}</span>
              </li>
            ))}
          </ul>
          <dl className="totals">
            <div><dt>Subtotal</dt><dd>{formatPrice(cart.totals.subtotalCents)}</dd></div>
            {cart.totals.discountCents > 0 && (
              <div><dt>Discount ({cart.promo?.code})</dt><dd className="discount">−{formatPrice(cart.totals.discountCents)}</dd></div>
            )}
            <div><dt>Shipping ({cart.shippingMethod})</dt><dd>{cart.promo?.freeShipping ? 'Free' : formatPrice(cart.totals.shippingCents)}</dd></div>
            <div><dt>Tax</dt><dd>Included</dd></div>
            <div className="totals-grand"><dt>Total</dt><dd>{formatPrice(cart.totals.totalCents)}</dd></div>
          </dl>
        </aside>
      </div>
    </main>
  );
}
