import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle, BookPlus, Download, Package, Pencil, TicketPercent, Trash2, Users, X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api, ApiClientError, downloadCsv } from '../lib/api';
import { formatPrice } from '../lib/cartMath';
import { EmptyState, ErrorState, SkeletonGrid } from '../components/shared';
import { useDialogFocus } from '../components/modalFocus';
import { FORMATS, GENRES, MOODS, ORDER_STATUSES, type AdminStats, type Book, type Order, type Promo, type Shelf } from '../types';

type Tab = 'dashboard' | 'books' | 'orders' | 'promos';

interface BookForm {
  title: string; author: string; isbn: string; genre: string; format: string; mood: string;
  publisher: string; publicationYear: number; pages: number; priceDollars: string; stock: number;
  description: string; sampleExcerpt: string; coverTheme: string; isFeatured: boolean; shelfSlugs: string[];
}

const EMPTY_BOOK: BookForm = {
  title: '', author: '', isbn: '', genre: 'Fiction', format: 'Paperback', mood: 'Reflective',
  publisher: '', publicationYear: 2024, pages: 0, priceDollars: '', stock: 0,
  description: '', sampleExcerpt: '', coverTheme: 'linen', isFeatured: false, shelfSlugs: [],
};

function bookToForm(b: Book): BookForm {
  return {
    title: b.title, author: b.author, isbn: b.isbn, genre: b.genre, format: b.format, mood: b.mood,
    publisher: b.publisher, publicationYear: b.publicationYear, pages: b.pages,
    priceDollars: String(b.priceCents / 100), stock: b.stock, description: b.description,
    sampleExcerpt: b.sampleExcerpt, coverTheme: b.coverTheme, isFeatured: b.isFeatured, shelfSlugs: [],
  };
}

function TrendChart({ trend }: { trend: AdminStats['trend'] }) {
  const max = Math.max(1, ...trend.map((t) => t.revenueCents));
  const W = 640; const H = 200; const padB = 28; const padT = 12;
  const barW = W / trend.length;
  return (
    <figure className="trend-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Revenue over the last 7 days" className="trend-svg">
        {trend.map((t, i) => {
          const h = Math.max(2, ((H - padB - padT) * t.revenueCents) / max);
          const x = i * barW + 6;
          const y = H - padB - h;
          return (
            <g key={t.date}>
              <title>{`${t.date}: ${formatPrice(t.revenueCents)} (${t.orders} orders)`}</title>
              <rect x={x} y={y} width={barW - 12} height={h} rx={4} fill={t.revenueCents > 0 ? '#8B2635' : '#E5DDD0'} />
              <text x={x + (barW - 12) / 2} y={H - 10} textAnchor="middle" fontSize="11" fill="#57534E">
                {t.date.slice(5)}
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption className="muted small">Revenue (excluding cancelled orders), last 7 days</figcaption>
    </figure>
  );
}

export function AdminPage() {
  const { user, ready } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>('dashboard');
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [books, setBooks] = useState<Book[] | null>(null);
  const [shelves, setShelves] = useState<Shelf[]>([]);
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [promos, setPromos] = useState<Promo[] | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const [orderStatusFilter, setOrderStatusFilter] = useState('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [trackingDraft, setTrackingDraft] = useState<Record<string, string>>({});
  const [statusDraft, setStatusDraft] = useState<Record<string, string>>({});

  const [editingId, setEditingId] = useState<number | null>(null);
  const [bookForm, setBookForm] = useState<BookForm>(EMPTY_BOOK);
  const [bookBusy, setBookBusy] = useState(false);
  const [bookSearch, setBookSearch] = useState('');
  const [bookModalOpen, setBookModalOpen] = useState(false);
  const closeBookModal = useCallback(() => setBookModalOpen(false), []);
  const closeBookRef = useDialogFocus(bookModalOpen, closeBookModal);
  const openCreateBook = () => { setEditingId(null); setBookForm(EMPTY_BOOK); setBookModalOpen(true); };

  const [promoForm, setPromoForm] = useState({ code: '', type: 'percent', value: 10, minDollars: '', maxUses: '', expiresAt: '', isActive: true });

  const loadStatic = useCallback(async () => {
    if (!user || user.role !== 'admin') return;
    setError('');
    try {
      const [statsData, booksData, shelfData, promoData] = await Promise.all([
        api<AdminStats>('/admin/stats'),
        api<{ items: Book[] }>('/books?limit=100&sort=newest'),
        api<Shelf[]>('/shelves', { auth: false }).catch(() => [] as Shelf[]),
        api<Promo[]>('/admin/promos'),
      ]);
      setStats(statsData);
      setBooks(booksData.items);
      setShelves(shelfData);
      setPromos(promoData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load admin data.');
    }
  }, [user]);

  const loadOrders = useCallback(async () => {
    if (!user || user.role !== 'admin') return;
    try {
      const q = new URLSearchParams({ limit: '50', page: '1' });
      if (orderStatusFilter !== 'all') q.set('status', orderStatusFilter);
      if (orderSearch.trim()) q.set('q', orderSearch.trim());
      const res = await api<{ items: Order[] }>(`/admin/orders?${q}`);
      setOrders(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load orders.');
    }
  }, [user, orderStatusFilter, orderSearch]);

  useEffect(() => { void loadStatic(); }, [loadStatic, reloadKey]);
  useEffect(() => { void loadOrders(); }, [loadOrders, reloadKey, tab]);

  // Graceful redirects for guests/non-admins (the API enforces RBAC regardless).
  useEffect(() => {
    if (!ready) return;
    if (!user) navigate('/login?from=/admin', { replace: true });
    else if (user.role !== 'admin') navigate('/account', { replace: true });
  }, [ready, user, navigate]);

  if (!ready) {
    return <main className="container section"><p className="muted">Checking your session…</p></main>;
  }
  if (!user || user.role !== 'admin') {
    return (
      <main className="container section">
        <p className="muted">Redirecting…</p>
      </main>
    );
  }

  const lowStock = (books ?? []).filter((b) => b.stock <= 5);
  const filteredBooks = (books ?? []).filter((b) => {
    const needle = bookSearch.trim().toLowerCase();
    return !needle || b.title.toLowerCase().includes(needle) || b.author.toLowerCase().includes(needle) || b.isbn.toLowerCase().includes(needle);
  });

  async function run(action: () => Promise<void>, success: string) {
    setError('');
    setNotice('');
    try {
      await action();
      setNotice(success);
      setReloadKey((k) => k + 1);
      return true;
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Action failed. Please try again.');
      return false;
    }
  }

  async function saveBook(e: React.FormEvent) {
    e.preventDefault();
    setBookBusy(true);
    const payload = {
      title: bookForm.title, author: bookForm.author, isbn: bookForm.isbn, genre: bookForm.genre,
      format: bookForm.format, mood: bookForm.mood, publisher: bookForm.publisher,
      publicationYear: Number(bookForm.publicationYear), pages: Number(bookForm.pages),
      priceCents: Math.round(Number(bookForm.priceDollars) * 100), stock: Number(bookForm.stock),
      description: bookForm.description, sampleExcerpt: bookForm.sampleExcerpt,
      coverTheme: bookForm.coverTheme, isFeatured: bookForm.isFeatured, shelfSlugs: bookForm.shelfSlugs,
    };
    const ok = await run(async () => {
      if (editingId) await api(`/admin/books/${editingId}`, { method: 'PATCH', body: payload });
      else await api('/admin/books', { body: payload });
    }, editingId ? 'Book updated.' : 'Book created.');
    setBookBusy(false);
    if (ok) {
      setEditingId(null);
      setBookForm(EMPTY_BOOK);
      setBookModalOpen(false);
    }
  }

  async function adjustStock(book: Book, delta: number) {
    await run(async () => {
      await api(`/admin/books/${book.id}`, { method: 'PATCH', body: { stock: Math.max(0, book.stock + delta) } });
    }, `Stock updated for “${book.title}”.`);
  }

  async function deleteBook(book: Book) {
    if (!window.confirm(`Delete “${book.title}”? This cannot be undone (books on orders are protected).`)) return;
    await run(async () => { await api(`/admin/books/${book.id}`, { method: 'DELETE' }); }, 'Book deleted.');
  }

  async function updateOrderStatus(order: Order) {
    const status = statusDraft[order.orderNumber] ?? order.status;
    const trackingNumber = trackingDraft[order.orderNumber]?.trim() || undefined;
    await run(async () => {
      await api(`/admin/orders/${order.id}/status`, { method: 'PATCH', body: { status, trackingNumber } });
    }, `Order ${order.orderNumber} updated.`);
  }

  async function savePromo(e: React.FormEvent) {
    e.preventDefault();
    await run(async () => {
      await api('/admin/promos', {
        body: {
          code: promoForm.code.toUpperCase(), type: promoForm.type, value: Number(promoForm.value),
          minSubtotalCents: Math.round(Number(promoForm.minDollars || 0) * 100),
          maxUses: promoForm.maxUses ? Number(promoForm.maxUses) : null,
          expiresAt: promoForm.expiresAt ? new Date(promoForm.expiresAt).toISOString() : null,
          isActive: promoForm.isActive,
        },
      });
    }, `Promo ${promoForm.code.toUpperCase()} created.`);
    setPromoForm({ code: '', type: 'percent', value: 10, minDollars: '', maxUses: '', expiresAt: '', isActive: true });
  }

  async function exportCsv(kind: 'orders' | 'low-stock') {
    setError('');
    try {
      if (kind === 'orders') {
        const q = new URLSearchParams();
        if (orderStatusFilter !== 'all') q.set('status', orderStatusFilter);
        if (orderSearch.trim()) q.set('q', orderSearch.trim());
        await downloadCsv(`/admin/export/orders.csv${q.toString() ? `?${q}` : ''}`, 'foliohaus-orders.csv');
      } else {
        await downloadCsv('/admin/export/low-stock.csv', 'foliohaus-low-stock.csv');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    }
  }

  return (
    <main className="container section">
      <header className="page-head">
        <h1>Operations portal</h1>
        <p className="muted">Signed in as {user.name} ({user.email}). Access is enforced server-side on every admin endpoint.</p>
      </header>

      {error && <div className="admin-alert"><ErrorState message={error} onRetry={() => setReloadKey((k) => k + 1)} /></div>}
      {notice && <p className="notice" role="status">{notice}</p>}

      <div className="tabs" role="tablist" aria-label="Admin sections">
        {([
          ['dashboard', 'Dashboard'],
          ['books', 'Books & Inventory'],
          ['orders', 'Orders'],
          ['promos', 'Promo Codes'],
        ] as [Tab, string][]).map(([value, label]) => (
          <button
            key={value} type="button" role="tab" aria-selected={tab === value}
            className={`tab ${tab === value ? 'active' : ''}`}
            onClick={() => setTab(value)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'dashboard' && (
        <section aria-label="Dashboard">
          {stats === null ? (
            <SkeletonGrid count={4} />
          ) : (
            <>
              <div className="kpi-grid">
                <article className="card kpi">
                  <p className="kpi-label">Total revenue</p>
                  <p className="kpi-value">{formatPrice(stats.revenueCents)}</p>
                  <p className="muted small">Excluding cancelled orders</p>
                </article>
                <article className="card kpi">
                  <p className="kpi-label"><Package size={14} aria-hidden="true" /> Active orders</p>
                  <p className="kpi-value">{stats.activeOrders}</p>
                  <p className="muted small">Pending + processing</p>
                </article>
                <article className="card kpi">
                  <p className="kpi-label"><AlertTriangle size={14} aria-hidden="true" /> Low-stock titles</p>
                  <p className="kpi-value">{stats.lowStockCount}</p>
                  <p className="muted small">Stock ≤ 5</p>
                </article>
                <article className="card kpi">
                  <p className="kpi-label"><Users size={14} aria-hidden="true" /> Customers</p>
                  <p className="kpi-value">{stats.totalCustomers}</p>
                  <p className="muted small">{stats.totalBooks} books in catalogue</p>
                </article>
              </div>

              <div className="card">
                <h2>Revenue trend</h2>
                <TrendChart trend={stats.trend} />
              </div>

              <div className="card">
                <div className="section-head">
                  <h2>Low-stock watchlist</h2>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => exportCsv('low-stock')}>
                    <Download size={15} aria-hidden="true" /> Export low-stock CSV
                  </button>
                </div>
                {lowStock.length === 0 ? (
                  <p className="muted">Nothing at five copies or below. The shelves are comfortable.</p>
                ) : (
                  <ul className="admin-list">
                    {lowStock.map((b) => (
                      <li key={b.id}>
                        <Link to={`/books/${b.slug}`}>{b.title}</Link>
                        <span className={`badge ${b.stock === 0 ? 'badge-out' : 'badge-low'}`}>{b.stock === 0 ? 'Out of stock' : `${b.stock} left`}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </section>
      )}

      {tab === 'books' && (
        <section aria-label="Books and inventory">
          <div className="admin-toolbar card">
            <label className="field inline grow">
              <span>Search by title, author, or ISBN</span>
              <input value={bookSearch} onChange={(e) => setBookSearch(e.target.value)} placeholder="e.g. harbor, Chen, 978-1-…" />
            </label>
            <button type="button" className="btn btn-primary" onClick={openCreateBook}>
              <BookPlus size={16} aria-hidden="true" /> Add book
            </button>
          </div>

          {bookModalOpen && (
          <div className="drawer-backdrop" onClick={closeBookModal}>
            <div className="book-modal" role="dialog" aria-modal="true" aria-label={editingId ? 'Edit book' : 'Add a book'} onClick={(e) => e.stopPropagation()}>
              <div className="drawer-head">
                <h2>{editingId ? 'Edit book' : 'Add a book'}</h2>
                <button
                  type="button" className="icon-btn" onClick={closeBookModal} aria-label="Close book form"
                  ref={closeBookRef as React.RefObject<HTMLButtonElement>}
                >
                  <X size={20} />
                </button>
              </div>
              <form onSubmit={saveBook}>
            <div className="form-grid">
              <label className="field"><span>Title *</span><input required value={bookForm.title} onChange={(e) => setBookForm((f) => ({ ...f, title: e.target.value }))} /></label>
              <label className="field"><span>Author *</span><input required value={bookForm.author} onChange={(e) => setBookForm((f) => ({ ...f, author: e.target.value }))} /></label>
              <label className="field"><span>ISBN *</span><input required value={bookForm.isbn} onChange={(e) => setBookForm((f) => ({ ...f, isbn: e.target.value }))} /></label>
              <label className="field"><span>Genre</span>
                <select value={bookForm.genre} onChange={(e) => setBookForm((f) => ({ ...f, genre: e.target.value }))}>
                  {GENRES.map((g) => <option key={g}>{g}</option>)}
                </select>
              </label>
              <label className="field"><span>Format</span>
                <select value={bookForm.format} onChange={(e) => setBookForm((f) => ({ ...f, format: e.target.value }))}>
                  {FORMATS.map((g) => <option key={g}>{g}</option>)}
                </select>
              </label>
              <label className="field"><span>Mood</span>
                <select value={bookForm.mood} onChange={(e) => setBookForm((f) => ({ ...f, mood: e.target.value }))}>
                  {MOODS.map((g) => <option key={g}>{g}</option>)}
                </select>
              </label>
              <label className="field"><span>Publisher</span><input value={bookForm.publisher} onChange={(e) => setBookForm((f) => ({ ...f, publisher: e.target.value }))} /></label>
              <label className="field"><span>Year</span><input type="number" value={bookForm.publicationYear} onChange={(e) => setBookForm((f) => ({ ...f, publicationYear: Number(e.target.value) }))} /></label>
              <label className="field"><span>Pages</span><input type="number" min="0" value={bookForm.pages} onChange={(e) => setBookForm((f) => ({ ...f, pages: Number(e.target.value) }))} /></label>
              <label className="field"><span>Price (USD) *</span><input type="number" min="0" step="0.01" required value={bookForm.priceDollars} onChange={(e) => setBookForm((f) => ({ ...f, priceDollars: e.target.value }))} /></label>
              <label className="field"><span>Stock *</span><input type="number" min="0" required value={bookForm.stock} onChange={(e) => setBookForm((f) => ({ ...f, stock: Number(e.target.value) }))} /></label>
              <label className="field"><span>Cover theme</span><input value={bookForm.coverTheme} onChange={(e) => setBookForm((f) => ({ ...f, coverTheme: e.target.value }))} /></label>
            </div>
            <label className="field"><span>Description</span><textarea rows={3} value={bookForm.description} onChange={(e) => setBookForm((f) => ({ ...f, description: e.target.value }))} /></label>
            <label className="field"><span>Reading sample excerpt (paragraphs separated by a blank line)</span>
              <textarea rows={6} value={bookForm.sampleExcerpt} onChange={(e) => setBookForm((f) => ({ ...f, sampleExcerpt: e.target.value }))} />
            </label>
            {shelves.length > 0 && (
              <fieldset className="filter-group">
                <legend>Curated shelves</legend>
                <div className="chip-wrap">
                  {shelves.map((s) => (
                    <button
                      key={s.slug} type="button"
                      className={`chip ${bookForm.shelfSlugs.includes(s.slug) ? 'active' : ''}`}
                      aria-pressed={bookForm.shelfSlugs.includes(s.slug)}
                      onClick={() => setBookForm((f) => ({
                        ...f,
                        shelfSlugs: f.shelfSlugs.includes(s.slug) ? f.shelfSlugs.filter((x) => x !== s.slug) : [...f.shelfSlugs, s.slug],
                      }))}
                    >
                      {s.title}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}
            <label className="checkbox-row">
              <input type="checkbox" checked={bookForm.isFeatured} onChange={(e) => setBookForm((f) => ({ ...f, isFeatured: e.target.checked }))} />
              Featured book
            </label>
            <div className="row-actions">
              <button type="submit" className="btn btn-primary" disabled={bookBusy}>{bookBusy ? 'Saving…' : editingId ? 'Save changes' : 'Create book'}</button>
              {editingId && (
                <button type="button" className="btn btn-ghost" onClick={() => { setEditingId(null); setBookForm(EMPTY_BOOK); setBookModalOpen(false); }}>Cancel</button>
              )}
            </div>
              </form>
            </div>
          </div>
          )}

          <h2 className="admin-section-title">Inventory ({filteredBooks.length} of {books?.length ?? 0})</h2>
          {books === null ? (
            <SkeletonGrid count={4} />
          ) : filteredBooks.length === 0 ? (
            <EmptyState title={bookSearch ? 'No books match that search' : 'No books yet'} body={bookSearch ? 'Try a different title, author, or ISBN.' : 'Add the first title with the Add book button.'} />
          ) : (
            <div className="table-wrap card">
              <table className="admin-table">
                <thead><tr><th>Title</th><th>Genre</th><th>Price</th><th>Stock</th><th>Actions</th></tr></thead>
                <tbody>
                  {filteredBooks.map((b) => (
                    <tr key={b.id}>
                      <td><Link to={`/books/${b.slug}`}>{b.title}</Link><span className="muted small block">{b.author}</span></td>
                      <td>{b.genre}<span className="muted small block">{b.format}</span></td>
                      <td className="mono">{formatPrice(b.priceCents)}</td>
                      <td>
                        <span className={`badge ${b.stock === 0 ? 'badge-out' : b.stock <= 5 ? 'badge-low' : 'badge-in'}`}>{b.stock}</span>
                        <span className="stock-btns">
                          <button type="button" className="icon-btn small" onClick={() => adjustStock(b, -1)} aria-label={`Decrease stock of ${b.title}`}>−1</button>
                          <button type="button" className="icon-btn small" onClick={() => adjustStock(b, 1)} aria-label={`Increase stock of ${b.title}`}>+1</button>
                        </span>
                      </td>
                      <td>
                        <span className="row-actions">
                          <button type="button" className="link-btn" onClick={() => { setEditingId(b.id); setBookForm(bookToForm(b)); setBookModalOpen(true); }}>
                            <Pencil size={14} aria-hidden="true" /> Edit
                          </button>
                          <button type="button" className="link-btn danger-link" onClick={() => deleteBook(b)}>
                            <Trash2 size={14} aria-hidden="true" /> Delete
                          </button>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === 'orders' && (
        <section aria-label="Order fulfillment">
          <div className="admin-toolbar card">
            <label className="field inline">
              <span>Status</span>
              <select value={orderStatusFilter} onChange={(e) => setOrderStatusFilter(e.target.value)}>
                <option value="all">All statuses</option>
                {ORDER_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
            <label className="field inline grow">
              <span>Search order number or email</span>
              <input value={orderSearch} onChange={(e) => setOrderSearch(e.target.value)} placeholder="FH-2026-… or reader@…" />
            </label>
            <button type="button" className="btn btn-secondary" onClick={() => exportCsv('orders')}>
              <Download size={15} aria-hidden="true" /> Export filtered CSV
            </button>
          </div>

          {orders === null ? (
            <SkeletonGrid count={3} />
          ) : orders.length === 0 ? (
            <EmptyState title="No orders match" body="Try a different status filter or search term." />
          ) : (
            <div className="table-wrap card">
              <table className="admin-table">
                <thead><tr><th>Order</th><th>Customer</th><th>Items</th><th>Total</th><th>Status</th><th>Tracking</th><th></th></tr></thead>
                <tbody>
                  {orders.map((o) => (
                    <tr key={o.orderNumber}>
                      <td>
                        <span className="mono">{o.orderNumber}</span>
                        <span className="muted small block">{new Date(o.createdAt).toLocaleDateString()} · {o.shippingMethod}</span>
                      </td>
                      <td>{o.userEmail}<span className="muted small block">{o.shippingName}</span></td>
                      <td>{o.items.map((i) => `${i.title} ×${i.quantity}`).join('; ')}</td>
                      <td className="mono">{formatPrice(o.totalCents)}</td>
                      <td>
                        <span className={`badge status-${o.status}`}>{o.status}</span>
                        <select
                          className="status-select"
                          value={statusDraft[o.orderNumber] ?? o.status}
                          onChange={(e) => setStatusDraft((d) => ({ ...d, [o.orderNumber]: e.target.value }))}
                          aria-label={`New status for ${o.orderNumber}`}
                        >
                          {ORDER_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                        </select>
                      </td>
                      <td>
                        <input
                          className="tracking-input"
                          placeholder={o.trackingNumber ?? 'e.g. TRK-123'}
                          value={trackingDraft[o.orderNumber] ?? ''}
                          onChange={(e) => setTrackingDraft((d) => ({ ...d, [o.orderNumber]: e.target.value }))}
                          aria-label={`Tracking number for ${o.orderNumber}`}
                        />
                      </td>
                      <td>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => updateOrderStatus(o)}>Update</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === 'promos' && (
        <section aria-label="Promo codes">
          <form className="card admin-form" onSubmit={savePromo}>
            <h2>New promo code <TicketPercent size={18} aria-hidden="true" /></h2>
            <div className="form-grid">
              <label className="field"><span>Code *</span><input required value={promoForm.code} onChange={(e) => setPromoForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))} placeholder="SPRING20" /></label>
              <label className="field"><span>Type</span>
                <select value={promoForm.type} onChange={(e) => setPromoForm((f) => ({ ...f, type: e.target.value }))}>
                  <option value="percent">Percentage</option>
                  <option value="fixed">Fixed cents off</option>
                </select>
              </label>
              <label className="field"><span>Value {promoForm.type === 'percent' ? '(%)' : '(cents)'} *</span>
                <input type="number" min="0" required value={promoForm.value} onChange={(e) => setPromoForm((f) => ({ ...f, value: Number(e.target.value) }))} />
              </label>
              <label className="field"><span>Min subtotal (USD)</span><input type="number" min="0" step="0.01" value={promoForm.minDollars} onChange={(e) => setPromoForm((f) => ({ ...f, minDollars: e.target.value }))} /></label>
              <label className="field"><span>Max uses (blank = unlimited)</span><input type="number" min="1" value={promoForm.maxUses} onChange={(e) => setPromoForm((f) => ({ ...f, maxUses: e.target.value }))} /></label>
              <label className="field"><span>Expires</span><input type="datetime-local" value={promoForm.expiresAt} onChange={(e) => setPromoForm((f) => ({ ...f, expiresAt: e.target.value }))} /></label>
            </div>
            <label className="checkbox-row">
              <input type="checkbox" checked={promoForm.isActive} onChange={(e) => setPromoForm((f) => ({ ...f, isActive: e.target.checked }))} />
              Active immediately
            </label>
            <button type="submit" className="btn btn-primary">Create promo</button>
          </form>

          <h2 className="admin-section-title">Existing codes</h2>
          {promos === null ? (
            <SkeletonGrid count={3} />
          ) : promos.length === 0 ? (
            <EmptyState title="No promo codes" body="Create the first code above." />
          ) : (
            <div className="table-wrap card">
              <table className="admin-table">
                <thead><tr><th>Code</th><th>Type</th><th>Value</th><th>Min subtotal</th><th>Uses</th><th>Expires</th><th>Active</th></tr></thead>
                <tbody>
                  {promos.map((p) => (
                    <tr key={p.id}>
                      <td className="mono">{p.code}</td>
                      <td>{p.type}</td>
                      <td className="mono">{p.type === 'percent' ? `${p.value}%` : formatPrice(p.value)}</td>
                      <td className="mono">{formatPrice(p.minSubtotalCents)}</td>
                      <td>{p.usedCount}{p.maxUses !== null ? ` / ${p.maxUses}` : ''}</td>
                      <td>{p.expiresAt ? new Date(p.expiresAt).toLocaleDateString() : 'Never'}</td>
                      <td>
                        <button
                          type="button"
                          className={`badge ${p.isActive ? 'badge-in' : 'badge-out'}`}
                          aria-pressed={p.isActive}
                          aria-label={`Toggle ${p.code} active`}
                          onClick={() => run(async () => {
                            await api(`/admin/promos/${p.id}`, { method: 'PATCH', body: { isActive: !p.isActive } });
                          }, `${p.code} ${p.isActive ? 'deactivated' : 'activated'}.`)}
                        >
                          {p.isActive ? 'Active' : 'Off'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </main>
  );
}
