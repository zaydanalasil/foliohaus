import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bookmark, Minus, Plus, Trash2 } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { formatPrice, SHIPPING_METHODS, type ShippingMethod } from '../lib/cartMath';
import { coverDataUri } from '../lib/coverGenerator';
import { ApiClientError } from '../lib/api';
import { EmptyState } from '../components/shared';

export function CartPage() {
  const cart = useCart();
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [promoError, setPromoError] = useState('');

  const active = cart.items.filter((i) => !i.saved);
  const saved = cart.items.filter((i) => i.saved);

  async function applyPromo(e: React.FormEvent) {
    e.preventDefault();
    setPromoError('');
    try {
      await cart.applyPromo(code);
    } catch (err) {
      setPromoError(err instanceof ApiClientError ? err.message : 'That promo code could not be applied.');
    }
  }

  return (
    <main className="container section">
      <h1>Your Cart</h1>
      {cart.items.length === 0 ? (
        <EmptyState
          title="Your cart is empty"
          body="No books yet — the shelves are full and the kettle is on."
          action={<Link to="/books" className="btn btn-primary">Browse books</Link>}
        />
      ) : (
        <div className="cart-layout">
          <section aria-label="Cart items">
            {active.length === 0 && <p className="muted">Everything is saved for later — move something back to shop.</p>}
            <ul className="cart-list">
              {active.map((item) => (
                <li key={item.bookId} className="cart-row card">
                  <img
                    src={coverDataUri({ title: item.title, author: item.author, genre: item.genre, theme: item.coverTheme })}
                    alt="" className="cart-thumb"
                  />
                  <div className="cart-row-main">
                    <Link to={`/books/${item.slug}`} className="cart-row-title">{item.title}</Link>
                    <p className="muted small">{item.author} · {item.format}</p>
                    <div className="qty-controls">
                      <button type="button" className="icon-btn small" onClick={() => cart.setQuantity(item.bookId, item.quantity - 1)} aria-label={`Decrease quantity of ${item.title}`}><Minus size={14} /></button>
                      <span>{item.quantity}</span>
                      <button type="button" className="icon-btn small" onClick={() => cart.setQuantity(item.bookId, item.quantity + 1)} disabled={item.quantity >= item.stock} aria-label={`Increase quantity of ${item.title}`}><Plus size={14} /></button>
                      {item.quantity >= item.stock && <span className="muted small">Max in stock</span>}
                    </div>
                  </div>
                  <div className="cart-row-side">
                    <span className="price">{formatPrice(item.priceCents * item.quantity)}</span>
                    <div className="row-actions">
                      <button type="button" className="link-btn" onClick={() => cart.toggleSaved(item.bookId)}>
                        <Bookmark size={14} aria-hidden="true" /> Save for later
                      </button>
                      <button type="button" className="link-btn danger-link" onClick={() => cart.remove(item.bookId)}>
                        <Trash2 size={14} aria-hidden="true" /> Remove
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>

            {saved.length > 0 && (
              <section aria-label="Saved for later" className="saved-block">
                <h2>Saved for later</h2>
                {saved.map((item) => (
                  <div key={item.bookId} className="saved-row card">
                    <span>{item.title} — {formatPrice(item.priceCents)}</span>
                    <button type="button" className="link-btn" onClick={() => cart.toggleSaved(item.bookId)}>Move to cart</button>
                    <button type="button" className="link-btn danger-link" onClick={() => cart.remove(item.bookId)}>Remove</button>
                  </div>
                ))}
              </section>
            )}
          </section>

          <aside className="card summary-card" aria-label="Order summary">
            <h2>Summary</h2>
            <form onSubmit={applyPromo} className="promo-row">
              <label htmlFor="cart-promo" className="sr-only">Promo code</label>
              <input id="cart-promo" value={code} onChange={(e) => setCode(e.target.value)} placeholder="WELCOME10 · READER15 · FREESHIP" />
              <button type="submit" className="btn btn-secondary" disabled={!code.trim()}>Apply</button>
            </form>
            {promoError && <p className="form-error" role="alert">{promoError}</p>}
            {cart.promo && (
              <p className="promo-applied">
                {cart.promo.code}: {cart.promo.freeShipping ? 'free shipping' : `−${formatPrice(cart.promo.discountCents)}`}
                <button type="button" className="link-btn" onClick={cart.clearPromo}>Remove</button>
              </p>
            )}
            <label className="field">
              <span>Shipping method</span>
              <select value={cart.shippingMethod} onChange={(e) => cart.setShippingMethod(e.target.value as ShippingMethod)}>
                {SHIPPING_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </label>
            <dl className="totals">
              <div><dt>Subtotal</dt><dd>{formatPrice(cart.totals.subtotalCents)}</dd></div>
              {cart.totals.discountCents > 0 && <div><dt>Discount</dt><dd className="discount">−{formatPrice(cart.totals.discountCents)}</dd></div>}
              <div><dt>Shipping</dt><dd>{cart.promo?.freeShipping ? 'Free' : formatPrice(cart.totals.shippingCents)}</dd></div>
              <div><dt>Tax</dt><dd>Included</dd></div>
              <div className="totals-grand"><dt>Total</dt><dd>{formatPrice(cart.totals.totalCents)}</dd></div>
            </dl>
            <button
              type="button"
              className="btn btn-primary btn-block"
              disabled={active.length === 0}
              onClick={() => navigate('/checkout')}
            >
              Checkout
            </button>
            <Link to="/books" className="btn btn-ghost btn-block">Continue browsing</Link>
          </aside>
        </div>
      )}
    </main>
  );
}
