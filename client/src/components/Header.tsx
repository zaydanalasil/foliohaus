import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { BookMarked, Heart, LogOut, Search, ShoppingBag, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';

export function Header() {
  const cart = useCart();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [wishCount, setWishCount] = useState(0);
  const location = useLocation();

  // Live wishlist count for signed-in readers; refreshes on navigation
  // (e.g. after saving/removing a book on the detail page).
  useEffect(() => {
    if (!user) { setWishCount(0); return; }
    let cancelled = false;
    api<unknown[]>('/wishlist')
      .then((w) => { if (!cancelled) setWishCount(w.length); })
      .catch(() => { if (!cancelled) setWishCount(0); });
    return () => { cancelled = true; };
  }, [user, location.pathname]);

  function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    const params = new URLSearchParams();
    if (query.trim()) params.set('q', query.trim());
    navigate(`/books${params.toString() ? `?${params}` : ''}`);
  }

  return (
    <header className="site-header">
      <div className="container header-inner">
        <Link to="/" className="brand" aria-label="FolioHaus home">
          <BookMarked size={28} aria-hidden="true" className="brand-mark" />
          <span className="brand-name">Folio<span className="brand-accent">Haus</span></span>
        </Link>
        <nav className="main-nav" aria-label="Primary">
          <NavLink to="/" end>Home</NavLink>
          <NavLink to="/books">Browse Books</NavLink>
          <NavLink to="/#shelves">Shelves</NavLink>
          {user?.role === 'admin' && <NavLink to="/admin">Admin</NavLink>}
        </nav>
        <form className="header-search" onSubmit={submitSearch} role="search">
          <Search size={16} aria-hidden="true" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search title, author, ISBN…"
            aria-label="Search books"
          />
        </form>
        <div className="header-actions">
          {user ? (
            <>
              <NavLink to="/account" className="header-user">
                <User size={17} aria-hidden="true" />
                <span>{user.name.split(' ')[0]}</span>
              </NavLink>
              <button type="button" className="icon-btn" onClick={logout} aria-label="Sign out">
                <LogOut size={18} />
              </button>
            </>
          ) : (
            <>
              <Link to="/login" className="nav-link-quiet">Sign in</Link>
              <Link to="/register" className="btn btn-secondary btn-sm">Join</Link>
            </>
          )}
          {user && (
            <Link
              to="/account"
              className="icon-btn"
              aria-label={`Wishlist, ${wishCount} saved book${wishCount === 1 ? '' : 's'}`}
            >
              <Heart size={19} aria-hidden="true" />
              {wishCount > 0 && <span className="cart-count" aria-hidden="true">{wishCount}</span>}
            </Link>
          )}
          <button
            type="button"
            className="icon-btn cart-btn"
            onClick={cart.openDrawer}
            aria-label={`Open cart, ${cart.activeCount} item${cart.activeCount === 1 ? '' : 's'}`}
          >
            <ShoppingBag size={20} />
            {cart.activeCount > 0 && <span className="cart-count" aria-hidden="true">{cart.activeCount}</span>}
          </button>
        </div>
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="container footer-inner">
        <div>
          <p className="brand-name footer-brand">Folio<span className="brand-accent">Haus</span></p>
          <p className="footer-tag">Curated shelves. Zero algorithmic noise.</p>
        </div>
        <nav aria-label="Footer" className="footer-nav">
          <Link to="/books">Browse Books</Link>
          <Link to="/cart">Your Cart</Link>
          <Link to="/account">Your Account</Link>
          <Link to="/login">Sign in</Link>
        </nav>
        <p className="muted small">Independent &amp; editorial since 2026. Prices include tax; demo payments are simulated.</p>
      </div>
    </footer>
  );
}
