import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BadgeCheck, Feather, Truck } from 'lucide-react';
import { BookCard } from '../components/BookCard';
import { EmptyState, ErrorState, SkeletonGrid } from '../components/States';
import { api } from '../lib/api';
import type { Book, Shelf } from '../types';

export function HomePage() {
  const [shelves, setShelves] = useState<Shelf[] | null>(null);
  const [featured, setFeatured] = useState<Book[] | null>(null);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(async () => {
    setError('');
    try {
      const [shelfData, bookData] = await Promise.all([
        api<Shelf[]>('/shelves', { auth: false }),
        api<{ items: Book[] }>('/books?sort=featured&limit=24', { auth: false }),
      ]);
      setShelves(shelfData);
      const featuredBooks = bookData.items.filter((b) => b.isFeatured);
      setFeatured(featuredBooks.length ? featuredBooks : bookData.items.slice(0, 4));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the shelves.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  return (
    <main>
      <section className="hero">
        <div className="container hero-inner">
          <p className="eyebrow">Independent · Editorial · Human-picked</p>
          <h1>Curated shelves.<br />Zero algorithmic noise.</h1>
          <p className="hero-sub">
            FolioHaus is a small bookstore with strong opinions and transparent prices.
            Every title was read, argued over, and shelved by a person — then priced in
            plain cents, with no dark patterns in sight.
          </p>
          <div className="hero-ctas">
            <Link to="/books" className="btn btn-primary btn-lg">Browse the shelves <ArrowRight size={17} aria-hidden="true" /></Link>
            <Link to="/books?genre=Fiction" className="btn btn-secondary btn-lg">Quiet rainy-day fiction</Link>
          </div>
          <ul className="hero-points">
            <li><BadgeCheck size={16} aria-hidden="true" /> Prices include tax — the total you see is the total you pay</li>
            <li><Truck size={16} aria-hidden="true" /> Standard, Express, or free local pickup</li>
            <li><Feather size={16} aria-hidden="true" /> WELCOME10 saves 10% on your first order</li>
          </ul>
        </div>
      </section>

      {error && (
        <section className="container section">
          <ErrorState message={error} onRetry={() => setReloadKey((k) => k + 1)} />
        </section>
      )}

      {!error && (
        <>
          {/* Curated Shelf Collections (header "Shelves" link anchors here) */}
          <div id="shelves">
            {shelves === null ? (
              <section className="container section"><SkeletonGrid count={4} /></section>
            ) : (
              shelves.map((shelf) => (
                <section key={shelf.id} className="container section shelf-section" aria-labelledby={`shelf-${shelf.slug}`}>
                  <div className="section-head">
                    <div>
                      <p className="shelf-eyebrow" style={{ color: shelf.accentColor }}>{shelf.subtitle}</p>
                      <h2 id={`shelf-${shelf.slug}`}>{shelf.title}</h2>
                      <p className="muted shelf-desc">{shelf.description}</p>
                    </div>
                    <Link to={`/books?shelf=${shelf.slug}`} className="link-btn" aria-label={`Browse the ${shelf.title} shelf`}>
                      View shelf <ArrowRight size={15} aria-hidden="true" />
                    </Link>
                  </div>
                  <div className="shelf-row">
                    {shelf.books.map((b) => <BookCard key={b.id} book={b} />)}
                  </div>
                </section>
              ))
            )}
          </div>

          {/* Featured Books grid */}
          <section className="container section" aria-labelledby="featured-heading">
            <div className="section-head">
              <div>
                <h2 id="featured-heading">Featured this season</h2>
                <p className="muted">Books our booksellers keep pressing into hands.</p>
              </div>
              <Link to="/books?sort=rating" className="link-btn">Highest rated <ArrowRight size={15} aria-hidden="true" /></Link>
            </div>
            {featured === null ? (
              <SkeletonGrid count={4} />
            ) : featured.length === 0 ? (
              <EmptyState title="No featured books yet" body="Our booksellers are still arguing. Check the full catalogue." />
            ) : (
              <div className="book-grid book-grid-4">
                {featured.slice(0, 4).map((b) => <BookCard key={b.id} book={b} />)}
              </div>
            )}
          </section>
        </>
      )}

      <section className="container section values-section">
        <h2 className="center">How FolioHaus works</h2>
        <div className="values-grid">
          <article>
            <h3>Read first, listed second</h3>
            <p>Nothing reaches a shelf until a bookseller has finished it and can defend it over coffee.</p>
          </article>
          <article>
            <h3>Transparent pricing</h3>
            <p>Every price, discount, and shipping tier is shown in full before checkout. Money is tracked in exact cents, never rounded surprises.</p>
          </article>
          <article>
            <h3>Orders you can follow</h3>
            <p>Pending to delivered, with a timeline in your account and honest stock counts — including when the last copy is genuinely the last.</p>
          </article>
        </div>
      </section>
    </main>
  );
}
