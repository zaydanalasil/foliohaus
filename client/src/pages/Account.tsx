import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BadgeCheck, Ban, Printer, ShoppingBag } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { api, ApiClientError } from '../lib/api';
import { formatPrice } from '../lib/cartMath';
import { coverDataUri } from '../lib/coverGenerator';
import { EmptyState, ErrorState, SkeletonGrid } from '../components/shared';
import type { Book, Order } from '../types';

const TIMELINE = ['pending', 'processing', 'shipped', 'delivered'];
const STATUS_LABEL: Record<string, string> = {
  pending: 'Pending', processing: 'Processing', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled',
};

function OrderTimeline({ status }: { status: string }) {
  if (status === 'cancelled') {
    return (
      <ol className="timeline cancelled">
        <li className="timeline-step done">
          <span className="timeline-dot" aria-hidden="true"><Ban size={13} /></span>
          <span>Cancelled — stock returned to the shelves</span>
        </li>
      </ol>
    );
  }
  const idx = TIMELINE.indexOf(status);
  return (
    <ol className="timeline" aria-label={`Order progress: ${STATUS_LABEL[status]}`}>
      {TIMELINE.map((s, i) => (
        <li key={s} className={`timeline-step ${i <= idx ? 'done' : ''} ${i === idx ? 'current' : ''}`} aria-current={i === idx ? 'step' : undefined}>
          <span className="timeline-dot" aria-hidden="true" />
          <span>{STATUS_LABEL[s]}</span>
        </li>
      ))}
    </ol>
  );
}

function Receipt({ order }: { order: Order }) {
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

export function AccountPage() {
  const { user, ready, logout, setUser } = useAuth();
  const cart = useCart();
  const navigate = useNavigate();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [wishlist, setWishlist] = useState<Book[] | null>(null);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [profileMsg, setProfileMsg] = useState('');
  const [receiptOrder, setReceiptOrder] = useState<Order | null>(null);
  const [busyOrder, setBusyOrder] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(async () => {
    if (!user) return;
    setError('');
    try {
      const [orderData, wishData] = await Promise.all([
        api<Order[]>('/orders/mine'),
        api<Book[]>('/wishlist'),
      ]);
      setOrders(orderData);
      setWishlist(wishData);
      setName(user.name);
      setReceiptOrder((cur) => (cur ? orderData.find((o) => o.orderNumber === cur.orderNumber) ?? cur : orderData[0] ?? null));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your account.');
    }
  }, [user]);

  useEffect(() => {
    if (ready && !user) navigate('/login?from=/account', { replace: true });
  }, [ready, user, navigate]);

  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  if (!ready || !user) {
    return (
      <main className="container section">
        <div className="skeleton skeleton-line wide" aria-busy="true" aria-label="Loading account" />
      </main>
    );
  }

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileMsg('');
    try {
      const updated = await api<{ id: number; name: string; email: string; role: string }>('/auth/me', {
        method: 'PATCH', body: { name },
      });
      setUser(updated);
      setProfileMsg('Profile updated.');
    } catch (err) {
      setProfileMsg(err instanceof ApiClientError ? err.message : 'Could not update your profile.');
    }
  }

  async function cancelOrder(orderNumber: string) {
    setBusyOrder(orderNumber);
    try {
      await api(`/orders/${orderNumber}/cancel`, { method: 'POST', body: {} });
      setReloadKey((k) => k + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel that order.');
    } finally {
      setBusyOrder('');
    }
  }

  async function removeFromWishlist(bookId: number) {
    await api(`/wishlist/${bookId}`, { method: 'DELETE' }).catch(() => undefined);
    setReloadKey((k) => k + 1);
  }

  return (
    <main className="container section">
      <header className="page-head">
        <h1>Your account</h1>
        <p className="muted">{user.name} · {user.email} · {user.role === 'admin' ? 'Administrator' : 'Reader'}</p>
      </header>

      {error && <ErrorState message={error} onRetry={() => setReloadKey((k) => k + 1)} />}

      <div className="account-grid">
        <section className="card" aria-labelledby="profile-heading">
          <h2 id="profile-heading">Profile</h2>
          <form onSubmit={saveProfile}>
            <label className="field">
              <span>Display name</span>
              <input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} />
            </label>
            <label className="field">
              <span>Email</span>
              <input value={user.email} disabled readOnly aria-readonly="true" />
            </label>
            <button type="submit" className="btn btn-primary">Save profile</button>
            {profileMsg && <p className="muted small" role="status">{profileMsg}</p>}
          </form>
          <button type="button" className="btn btn-ghost" onClick={() => { logout(); navigate('/'); }}>
            Sign out
          </button>
          {user.role === 'admin' && (
            <p><Link to="/admin" className="link-btn">Open the admin portal →</Link></p>
          )}
        </section>

        <section aria-labelledby="wishlist-heading">
          <h2 id="wishlist-heading">Your wishlist</h2>
          {wishlist === null ? (
            <SkeletonGrid count={2} />
          ) : wishlist.length === 0 ? (
            <div className="card">
              <EmptyState title="Nothing saved yet" body="Tap the heart on any book to keep it here for later." />
            </div>
          ) : (
            <ul className="wishlist-list">
              {wishlist.map((b) => (
                <li key={b.id} className="card wishlist-row">
                  <img
                    src={coverDataUri({ title: b.title, author: b.author, genre: b.genre, theme: b.coverTheme })}
                    alt="" className="cart-thumb"
                  />
                  <div className="wishlist-main">
                    <Link to={`/books/${b.slug}`}>{b.title}</Link>
                    <p className="muted small">{b.author} · {formatPrice(b.priceCents)}{b.stock <= 0 ? ' · Out of stock' : ''}</p>
                  </div>
                  <div className="row-actions">
                    <button type="button" className="btn btn-secondary btn-sm" disabled={b.stock <= 0} onClick={() => cart.add(b)}>
                      <ShoppingBag size={14} aria-hidden="true" /> Add to cart
                    </button>
                    <button type="button" className="link-btn danger-link" onClick={() => removeFromWishlist(b.id)}>Remove</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="section" aria-labelledby="orders-heading">
        <h2 id="orders-heading">My orders</h2>
        {orders === null ? (
          <SkeletonGrid count={2} />
        ) : orders.length === 0 ? (
          <EmptyState
            title="No orders yet"
            body="When you place an order it will appear here with a live timeline."
            action={<Link to="/books" className="btn btn-primary">Browse books</Link>}
          />
        ) : (
          <ul className="order-list">
            {orders.map((order) => (
              <li key={order.orderNumber} className="card order-card">
                <div className="order-head">
                  <div>
                    <p className="mono order-number">{order.orderNumber}</p>
                    <p className="muted small">
                      {new Date(order.createdAt).toLocaleString()} · {order.items.reduce((n, i) => n + i.quantity, 0)} item(s)
                      {order.trackingNumber && <> · Tracking <span className="mono">{order.trackingNumber}</span></>}
                    </p>
                  </div>
                  <div className="order-head-actions">
                    <span className={`badge status-${order.status}`}>{order.status}</span>
                    <span className="price">{formatPrice(order.totalCents)}</span>
                  </div>
                </div>
                <OrderTimeline status={order.status} />
                <ul className="order-items-line">
                  {order.items.map((i) => (
                    <li key={i.id}>
                      {i.title} <span className="muted">× {i.quantity} · {formatPrice(i.unitPriceCents)}</span>
                    </li>
                  ))}
                </ul>
                <div className="order-actions">
                  {(order.status === 'pending' || order.status === 'processing') && (
                    <button
                      type="button" className="btn btn-secondary btn-sm"
                      disabled={busyOrder === order.orderNumber}
                      onClick={() => cancelOrder(order.orderNumber)}
                    >
                      {busyOrder === order.orderNumber ? 'Cancelling…' : 'Cancel order'}
                    </button>
                  )}
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setReceiptOrder(order)}>
                    <Printer size={14} aria-hidden="true" /> Receipt
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {receiptOrder && orders && orders.length > 0 && (
        <section className="section" aria-labelledby="receipt-heading">
          <div className="section-head">
            <h2 id="receipt-heading">Receipt</h2>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => window.print()}>
              <Printer size={15} aria-hidden="true" /> Print receipt
            </button>
          </div>
          <p className="muted small"><BadgeCheck size={13} aria-hidden="true" /> Use print to save a clean invoice copy — everything else on the page is hidden.</p>
          <Receipt order={receiptOrder} />
        </section>
      )}
    </main>
  );
}
