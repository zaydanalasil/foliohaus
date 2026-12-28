import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bookmark, Minus, Plus, Trash2, Truck, X } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { formatPrice, SHIPPING_METHODS, type ShippingMethod } from '../lib/cartMath';
import { coverDataUri } from '../lib/coverGenerator';
import { ApiClientError } from '../lib/api';
import { useDialogFocus } from './modalFocus';

export function CartDrawer() {
  const cart = useCart();
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [promoError, setPromoError] = useState('');
  const [promoBusy, setPromoBusy] = useState(false);
  const closeRef = useDialogFocus(cart.drawerOpen, cart.closeDrawer);

  if (!cart.drawerOpen) return null;

  const active = cart.items.filter((i) => !i.saved);
  const saved = cart.items.filter((i) => i.saved);

  async function applyPromo(e: React.FormEvent) {
    e.preventDefault();
    setPromoError('');
    setPromoBusy(true);
    try {
      await cart.applyPromo(code);
    } catch (err) {
      setPromoError(err instanceof ApiClientError ? err.message : 'That promo code could not be applied.');
    } finally {
      setPromoBusy(false);
    }
  }

  return (
    <div className="drawer-backdrop" onClick={cart.closeDrawer}>
      <aside
        className="cart-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Shopping cart"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawer-head">
          <h2>Your Cart {cart.activeCount > 0 && <span className="muted">({cart.activeCount})</span>}</h2>
          <button
            type="button"
            className="icon-btn"
            onClick={cart.closeDrawer}
            aria-label="Close cart"
            ref={closeRef as React.RefObject<HTMLButtonElement>}
          >
            <X size={20} />
          </button>
        </div>

        {active.length === 0 && saved.length === 0 && (
          <div className="drawer-empty">
            <p>Your cart is empty — the shelves, however, are full.</p>
            <Link to="/books" className="btn btn-primary" onClick={cart.closeDrawer}>Browse books</Link>
          </div>
        )}

        {active.length > 0 && (
          <>
            <ul className="drawer-items">
              {active.map((item) => (
                <li key={item.bookId} className="drawer-item">
                  <img
                    src={coverDataUri({ title: item.title, author: item.author, genre: item.genre, theme: item.coverTheme })}
                    alt=""
                    className="drawer-thumb"
                  />
                  <div className="drawer-item-main">
                    <Link to={`/books/${item.slug}`} onClick={cart.closeDrawer}>{item.title}</Link>
                    <p className="muted small">{item.format} · {formatPrice(item.priceCents)}</p>
                    <div className="qty-controls">
                      <button type="button" className="icon-btn small" onClick={() => cart.setQuantity(item.bookId, item.quantity - 1)} aria-label={`Decrease quantity of ${item.title}`}>
                        <Minus size={14} />
                      </button>
                      <span aria-label={`Quantity ${item.quantity}`}>{item.quantity}</span>
                      <button
                        type="button" className="icon-btn small"
                        onClick={() => cart.setQuantity(item.bookId, item.quantity + 1)}
                        disabled={item.quantity >= item.stock}
                        aria-label={`Increase quantity of ${item.title}`}
                      >
                        <Plus size={14} />
                      </button>
                      {item.quantity >= item.stock && <span className="muted small">Max stock</span>}
                    </div>
                  </div>
                  <div className="drawer-item-side">
                    <span className="price">{formatPrice(item.priceCents * item.quantity)}</span>
                    <button type="button" className="icon-btn small" onClick={() => cart.toggleSaved(item.bookId)} aria-label={`Save ${item.title} for later`}>
                      <Bookmark size={15} />
                    </button>
                    <button type="button" className="icon-btn small danger" onClick={() => cart.remove(item.bookId)} aria-label={`Remove ${item.title} from cart`}>
                      <Trash2 size={15} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>

            <form className="promo-row" onSubmit={applyPromo}>
              <label htmlFor="drawer-promo" className="sr-only">Promo code</label>
              <input
                id="drawer-promo"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Promo code (try WELCOME10)"
                disabled={promoBusy}
              />
              <button type="submit" className="btn btn-secondary" disabled={promoBusy || !code.trim()}>Apply</button>
            </form>
            {promoError && <p className="form-error" role="alert">{promoError}</p>}
            {cart.promo && (
              <p className="promo-applied">
                {cart.promo.code} applied
                {cart.promo.freeShipping ? ' — free shipping' : ` — saves ${formatPrice(cart.promo.discountCents)}`}
                <button type="button" className="link-btn" onClick={cart.clearPromo}>Remove</button>
              </p>
            )}
            {cart.promoMessage && !cart.promo && <p className="muted small">{cart.promoMessage}</p>}

            <label className="field">
              <span><Truck size={14} aria-hidden="true" /> Shipping</span>
              <select
                value={cart.shippingMethod}
                onChange={(e) => cart.setShippingMethod(e.target.value as ShippingMethod)}
                aria-label="Shipping method"
              >
                {SHIPPING_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </label>

            <dl className="totals">
              <div><dt>Subtotal</dt><dd>{formatPrice(cart.totals.subtotalCents)}</dd></div>
              {cart.totals.discountCents > 0 && (
                <div><dt>Discount</dt><dd className="discount">−{formatPrice(cart.totals.discountCents)}</dd></div>
              )}
              <div><dt>Shipping</dt><dd>{cart.promo?.freeShipping ? 'Free' : formatPrice(cart.totals.shippingCents)}</dd></div>
              <div className="totals-grand"><dt>Total</dt><dd>{formatPrice(cart.totals.totalCents)}</dd></div>
            </dl>

            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={() => { cart.closeDrawer(); navigate('/checkout'); }}
            >
              Proceed to Checkout
            </button>
            <button type="button" className="btn btn-ghost btn-block" onClick={cart.closeDrawer}>Continue shopping</button>
          </>
        )}

        {saved.length > 0 && (
          <section className="saved-section" aria-label="Saved for later">
            <h3>Saved for later</h3>
            {saved.map((item) => (
              <div key={item.bookId} className="saved-row">
                <span>{item.title} — {formatPrice(item.priceCents)}</span>
                <button type="button" className="link-btn" onClick={() => cart.toggleSaved(item.bookId)}>Move to cart</button>
              </div>
            ))}
          </section>
        )}
      </aside>
    </div>
  );
}
