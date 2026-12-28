import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { BadgeCheck, BookOpen, Heart, Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { BookCard } from '../components/BookCard';
import { SampleReader } from '../components/SampleReader';
import { EmptyState, ErrorState, Stars, stockBadge } from '../components/shared';
import { api, ApiClientError } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { coverDataUri } from '../lib/coverGenerator';
import { capQuantity, formatPrice } from '../lib/cartMath';
import type { BookDetail as BookDetailType, Review } from '../types';

function SkeletonDetail() {
  return (
    <div className="detail-grid" aria-busy="true" aria-label="Loading book">
      <div className="skeleton skeleton-cover-large" />
      <div>
        <div className="skeleton skeleton-line wide" />
        <div className="skeleton skeleton-line" />
        <div className="skeleton skeleton-line" />
        <div className="skeleton skeleton-line short" />
      </div>
    </div>
  );
}

export function BookDetailPage() {
  const { slug = '' } = useParams();
  const cart = useCart();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [book, setBook] = useState<BookDetailType | null>(null);
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [error, setError] = useState('');
  const [sampleOpen, setSampleOpen] = useState(false);
  const [qty, setQtyLocal] = useState(1);
  const [saved, setSaved] = useState(false);
  const [reviewForm, setReviewForm] = useState({ rating: 5, title: '', body: '' });
  const [reviewError, setReviewError] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(async () => {
    setError('');
    try {
      const [bookData, reviewData] = await Promise.all([
        api<BookDetailType>(`/books/${slug}`, { auth: false }),
        api<Review[]>(`/books/${slug}/reviews`, { auth: false }),
      ]);
      setBook(bookData);
      setReviews(reviewData);
      setQtyLocal(1);
      if (user) {
        try {
          const wishlist = await api<{ id: number }[]>('/wishlist');
          setSaved(wishlist.some((b) => b.id === bookData.id));
        } catch { /* guest or wishlist unavailable */ }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load this book.');
    }
  }, [slug, user]);

  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  async function toggleWishlist() {
    if (!book) return;
    if (!user) { navigate('/login'); return; }
    try {
      if (saved) {
        await api(`/wishlist/${book.id}`, { method: 'DELETE' });
        setSaved(false);
      } else {
        await api(`/wishlist/${book.id}`, { method: 'POST', body: {} });
        setSaved(true);
      }
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Could not update your wishlist.');
    }
  }

  async function submitReview(e: React.FormEvent) {
    e.preventDefault();
    setReviewError('');
    setReviewBusy(true);
    try {
      await api(`/books/${slug}/reviews`, { body: reviewForm });
      setReviewForm({ rating: 5, title: '', body: '' });
      setReloadKey((k) => k + 1);
    } catch (err) {
      setReviewError(err instanceof ApiClientError ? err.message : 'Could not post your review.');
    } finally {
      setReviewBusy(false);
    }
  }

  async function deleteReview(id: number) {
    try {
      await api(`/reviews/${id}`, { method: 'DELETE' });
      setReloadKey((k) => k + 1);
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Could not delete that review.');
    }
  }

  if (error) {
    return (
      <main className="container section">
        <ErrorState message={error} onRetry={() => setReloadKey((k) => k + 1)} />
      </main>
    );
  }
  if (!book) {
    return <main className="container section"><SkeletonDetail /></main>;
  }

  const badge = stockBadge(book.stock);
  const cover = coverDataUri({ title: book.title, author: book.author, genre: book.genre, theme: book.coverTheme });

  return (
    <main className="container section">
      <p className="breadcrumb">
        <Link to="/books">Books</Link> · <span>{book.genre}</span>
        {book.shelves.map((s) => (
          <span key={s.slug}> · <Link to={`/books?shelf=${s.slug}`}>{s.title}</Link></span>
        ))}
      </p>

      <div className="detail-grid">
        <div className="detail-cover">
          <img src={cover} alt={`Cover of ${book.title} by ${book.author}`} />
          <button type="button" className="btn btn-secondary btn-block" onClick={() => setSampleOpen(true)}>
            <BookOpen size={16} aria-hidden="true" /> Read a sample
          </button>
        </div>

        <div className="detail-main">
          <p className="book-genre">{book.genre} · {book.format} · {book.mood}</p>
          <h1 className="detail-title">{book.title}</h1>
          <p className="detail-author">by {book.author}</p>
          <p className="book-rating large">
            <Stars value={book.ratingAvg} size={17} />
            <span>{book.ratingAvg ? book.ratingAvg.toFixed(1) : 'Not yet rated'}</span>
            {book.ratingCount > 0 && <span className="muted">· {book.ratingCount} reviews</span>}
          </p>
          <p className="detail-price">{formatPrice(book.priceCents)}</p>
          <span className={`badge badge-${badge.kind} badge-lg`}>
            {badge.label}
            {book.stock > 0 && book.stock <= 5 ? ' — order soon' : ''}
          </span>

          <p className="detail-desc">{book.description}</p>

          <div className="detail-actions">
            <div className="qty-controls qty-lg">
              <button type="button" className="icon-btn" onClick={() => setQtyLocal((q) => Math.max(1, q - 1))} aria-label="Decrease quantity">
                <Minus size={15} />
              </button>
              <span aria-label={`Quantity ${qty}`}>{qty}</span>
              <button
                type="button" className="icon-btn"
                onClick={() => setQtyLocal((q) => capQuantity(q + 1, book.stock))}
                disabled={qty >= book.stock}
                aria-label="Increase quantity"
              >
                <Plus size={15} />
              </button>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              disabled={book.stock <= 0}
              onClick={() => cart.add(book, qty)}
            >
              <ShoppingBag size={17} aria-hidden="true" /> Add to Cart
            </button>
            <button
              type="button"
              className={`btn ${saved ? 'btn-primary' : 'btn-secondary'}`}
              onClick={toggleWishlist}
              aria-pressed={saved}
            >
              <Heart size={16} fill={saved ? 'currentColor' : 'none'} aria-hidden="true" />
              {saved ? 'Saved' : 'Save to Wishlist'}
            </button>
          </div>

          <dl className="spec-table">
            <div><dt>ISBN</dt><dd className="mono">{book.isbn}</dd></div>
            <div><dt>Publisher</dt><dd>{book.publisher || '—'}</dd></div>
            <div><dt>Published</dt><dd>{book.publicationYear}</dd></div>
            <div><dt>Pages</dt><dd>{book.pages}</dd></div>
            <div><dt>Format</dt><dd>{book.format}</dd></div>
            <div><dt>Mood</dt><dd>{book.mood}</dd></div>
            <div><dt>Weight</dt><dd>{book.format === 'E-Book' ? '—' : `${Math.max(180, Math.round(book.pages * 1.4))} g`}</dd></div>
          </dl>
        </div>
      </div>

      <section className="section" aria-labelledby="reviews-heading">
        <h2 id="reviews-heading">Reader reviews</h2>
        {reviews === null ? (
          <p className="muted">Loading reviews…</p>
        ) : reviews.length === 0 ? (
          <EmptyState title="No reviews yet" body="Be the first reader to tell us what you thought — honestly, please." />
        ) : (
          <ul className="review-list">
            {reviews.map((r) => (
              <li key={r.id} className="review-card">
                <div className="review-head">
                  <Stars value={r.rating} size={15} />
                  <strong>{r.title}</strong>
                  {r.isVerifiedPurchase && (
                    <span className="badge badge-in"><BadgeCheck size={13} aria-hidden="true" /> Verified buyer</span>
                  )}
                </div>
                <p>{r.body}</p>
                <p className="muted small">
                  {r.userName} · {new Date(r.createdAt).toLocaleDateString()}
                  {(user && (user.id === r.userId || user.role === 'admin')) && (
                    <button type="button" className="link-btn danger-link" onClick={() => deleteReview(r.id)} aria-label={`Delete review by ${r.userName}`}>
                      <Trash2 size={13} aria-hidden="true" /> Delete
                    </button>
                  )}
                </p>
              </li>
            ))}
          </ul>
        )}

        {user ? (
          <form className="review-form card" onSubmit={submitReview}>
            <h3>Write a review</h3>
            {reviewError && <p className="form-error" role="alert">{reviewError}</p>}
            <label className="field">
              <span>Your rating</span>
              <select value={reviewForm.rating} onChange={(e) => setReviewForm((f) => ({ ...f, rating: Number(e.target.value) }))}>
                {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} star{n === 1 ? '' : 's'}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Headline</span>
              <input value={reviewForm.title} onChange={(e) => setReviewForm((f) => ({ ...f, title: e.target.value }))} required maxLength={120} placeholder="Sum it up in a line" />
            </label>
            <label className="field">
              <span>Your review</span>
              <textarea value={reviewForm.body} onChange={(e) => setReviewForm((f) => ({ ...f, body: e.target.value }))} required rows={4} maxLength={3000} placeholder="What stayed with you?" />
            </label>
            <button type="submit" className="btn btn-primary" disabled={reviewBusy}>{reviewBusy ? 'Posting…' : 'Post review'}</button>
          </form>
        ) : (
          <p className="muted">
            <Link to="/login">Sign in</Link> to leave a review.
          </p>
        )}
      </section>

      {book.related.length > 0 && (
        <section className="section" aria-labelledby="related-heading">
          <h2 id="related-heading">From the same shelf</h2>
          <div className="book-grid book-grid-4">
            {book.related.map((b) => <BookCard key={b.id} book={b} />)}
          </div>
        </section>
      )}

      <SampleReader book={book} open={sampleOpen} onClose={() => setSampleOpen(false)} />
    </main>
  );
}
