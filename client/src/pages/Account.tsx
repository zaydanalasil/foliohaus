import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BadgeCheck, Ban, Printer } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { api, ApiClientError } from '../lib/api';
import { formatPrice } from '../lib/cartMath';
import { coverDataUri } from '../lib/coverGenerator';
import { EmptyState, ErrorState, SkeletonGrid } from '../components/shared';
import { Receipt } from '../components/Receipt';
import type { Book, Order } from '../types';

const TIMELINE = ['pending', 'processing', 'shipped', 'delivered'];
const STATUS_LABEL: Record<string, string> = {
  pending: 'Pending', processing: 'Processing', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled',
};

type Tab = 'orders' | 'wishlist' | 'profile';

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

export function AccountPage() {
  const { user, ready, logout, setUser } = useAuth();
  const cart = useCart();
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>('orders');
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

  const TABS: [Tab, string][] = [
    ['orders', 'My Orders'],
    ['wishlist', 'Wishlist'],
    ['profile', 'Profile'],
  ];

  return (
    <main className="container section">
      <header className="page-head">
        <h1>Your account</h1>
        <p className="muted">{user.name} · {user.email} · {user.role === 'admin' ? 'Administrator' : 'Reader'}</p>
      </header>

      {error && <ErrorState message={error} onRetry={() => setReloadKey((k) => k + 1)} />}

      <div className="tabs" role="tablist" aria-label="Account sections">
        {TABS.map(([value, label]) => (
          <button
            key={value} type="button" role="tab" aria-selected={tab === value}
            className={`tab ${tab === value ? 'active' : ''}`}
            onClick={() => setTab(value)}
          >
            {label}
            {value === 'wishlist' && wishlist && wishlist.length > 0 ? ` (${wishlist.length})` : ''}
            {value === 'orders' && orders && orders.length > 0 ? ` (${orders.length})` : ''}
          </button>
        ))}
      </div>

      {tab === 'profile' && (
        <section className="card narrow" aria-labelledby="profile-heading">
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
      )}

      {tab === 'wishlist' && (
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
                      Add to cart
                    </button>
                    <button type="button" className="link-btn danger-link" onClick={() => removeFromWishlist(b.id)}>Remove</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {tab === 'orders' && (
        <section aria-labelledby="orders-heading">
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
            <>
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
                      <Link to={`/orders/${order.orderNumber}/receipt`} className="btn btn-ghost btn-sm">
                        Printable receipt page
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>

              {receiptOrder && (
                <div className="section">
                  <div className="section-head">
                    <h2>Receipt preview</h2>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => window.print()}>
                      <Printer size={15} aria-hidden="true" /> Print receipt
                    </button>
                  </div>
                  <p className="muted small"><BadgeCheck size={13} aria-hidden="true" /> Print hides everything except the invoice.</p>
                  <Receipt order={receiptOrder} />
                </div>
              )}
            </>
          )}
        </section>
      )}
    </main>
  );
}
