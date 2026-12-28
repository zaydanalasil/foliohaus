import { Link, useNavigate } from 'react-router-dom';
import { Heart, ShoppingBag } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { coverDataUri } from '../lib/coverGenerator';
import { formatPrice } from '../lib/cartMath';
import { Stars, stockBadge } from './Stars';
import { api } from '../lib/api';
import type { Book } from '../types';
import { useState } from 'react';

export function BookCard({ book, savedIds, onWishlistChange }: {
  book: Book;
  savedIds?: Set<number>;
  onWishlistChange?: () => void;
}) {
  const cart = useCart();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [saved, setSaved] = useState(Boolean(savedIds?.has(book.id)));
  const badge = stockBadge(book.stock);
  const cover = coverDataUri({ title: book.title, author: book.author, genre: book.genre, theme: book.coverTheme });

  async function toggleWishlist() {
    if (!user) {
      navigate('/login');
      return;
    }
    try {
      if (saved) {
        await api(`/wishlist/${book.id}`, { method: 'DELETE' });
        setSaved(false);
      } else {
        await api(`/wishlist/${book.id}`, { method: 'POST', body: {} });
        setSaved(true);
      }
      onWishlistChange?.();
    } catch {
      /* surface via account page fetch; keep UI optimistic-free */
    }
  }

  return (
    <article className="book-card">
      <div className="book-card-cover">
        <Link to={`/books/${book.slug}`} aria-label={`View ${book.title}`}>
          <img src={cover} alt={`Cover of ${book.title} by ${book.author}`} loading="lazy" />
        </Link>
        <button
          type="button"
          className={`icon-btn wishlist-btn ${saved ? 'active' : ''}`}
          onClick={toggleWishlist}
          aria-label={saved ? `Remove ${book.title} from wishlist` : `Save ${book.title} to wishlist`}
          aria-pressed={saved}
        >
          <Heart size={17} fill={saved ? 'currentColor' : 'none'} />
        </button>
      </div>
      <div className="book-card-body">
        <p className="book-genre">{book.genre} · {book.format}</p>
        <h3 className="book-title">
          <Link to={`/books/${book.slug}`}>{book.title}</Link>
        </h3>
        <p className="book-author">by {book.author}</p>
        <p className="book-rating">
          <Stars value={book.ratingAvg} />
          <span>{book.ratingAvg ? book.ratingAvg.toFixed(1) : 'New'}</span>
          {book.ratingCount > 0 && <span className="muted">({book.ratingCount})</span>}
        </p>
        <div className="book-card-foot">
          <span className="price">{formatPrice(book.priceCents)}</span>
          <span className={`badge badge-${badge.kind}`}>{badge.label}</span>
        </div>
        <button
          type="button"
          className="btn btn-primary btn-block"
          disabled={book.stock <= 0}
          onClick={() => cart.add(book)}
        >
          <ShoppingBag size={16} aria-hidden="true" />
          {book.stock <= 0 ? 'Out of Stock' : 'Add to Cart'}
        </button>
      </div>
    </article>
  );
}
