import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { RotateCcw, Search, SlidersHorizontal } from 'lucide-react';
import { BookCard } from '../components/BookCard';
import { EmptyState, ErrorState, SkeletonGrid } from '../components/States';
import { api } from '../lib/api';
import {
  DEFAULT_CATALOG_PARAMS, parseCatalogParams, serializeCatalogParams, toggleGenre,
  type CatalogParams,
} from '../lib/urlState';
import { FORMATS, GENRES, MOODS, type Book, type Paged } from '../types';

const SORT_OPTIONS = [
  { value: 'featured', label: 'Featured' },
  { value: 'price-asc', label: 'Price: Low to High' },
  { value: 'price-desc', label: 'Price: High to Low' },
  { value: 'rating', label: 'Highest Rated' },
  { value: 'newest', label: 'Newest' },
];

export function CatalogPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const params = useMemo(() => parseCatalogParams(searchParams), [searchParams]);

  const [searchInput, setSearchInput] = useState(params.q);
  const [minDollars, setMinDollars] = useState(params.minPriceCents !== null ? String(params.minPriceCents / 100) : '');
  const [maxDollars, setMaxDollars] = useState(params.maxPriceCents !== null ? String(params.maxPriceCents / 100) : '');
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [data, setData] = useState<Paged<Book> | null>(null);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const debounceRef = useRef<number | null>(null);

  const update = useCallback((patch: Partial<CatalogParams>) => {
    const next = { ...params, ...patch, page: patch.page ?? 1 };
    setSearchParams(serializeCatalogParams(next), { replace: true });
  }, [params, setSearchParams]);

  // Keep local inputs in sync when the URL changes elsewhere (e.g. header search).
  useEffect(() => { setSearchInput(params.q); }, [params.q]);
  useEffect(() => { setMinDollars(params.minPriceCents !== null ? String(params.minPriceCents / 100) : ''); }, [params.minPriceCents]);
  useEffect(() => { setMaxDollars(params.maxPriceCents !== null ? String(params.maxPriceCents / 100) : ''); }, [params.maxPriceCents]);

  // Debounced search -> URL.
  useEffect(() => {
    if (searchInput === params.q) return;
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(() => {
      update({ q: searchInput });
    }, 350);
    return () => { if (debounceRef.current) window.clearTimeout(debounceRef.current); };
  }, [searchInput, params.q, update]);

  useEffect(() => {
    let cancelled = false;
    setError('');
    const query = new URLSearchParams();
    if (params.q) query.set('q', params.q);
    if (params.genres.length) query.set('genre', params.genres.join(','));
    if (params.format) query.set('format', params.format);
    if (params.mood) query.set('mood', params.mood);
    if (params.minPriceCents !== null) query.set('minPrice', String(params.minPriceCents));
    if (params.maxPriceCents !== null) query.set('maxPrice', String(params.maxPriceCents));
    if (params.inStockOnly) query.set('inStock', 'true');
    if (params.shelf) query.set('shelf', params.shelf);
    if (params.sort !== 'featured') query.set('sort', params.sort);
    query.set('page', String(params.page));
    query.set('limit', '12');
    api<Paged<Book>>(`/books?${query}`, { auth: false })
      .then((res) => { if (!cancelled) setData(res); })
      .catch((err) => { if (!cancelled) { setData(null); setError(err instanceof Error ? err.message : 'Could not load books.'); } });
    return () => { cancelled = true; };
  }, [params, reloadKey]);

  const activeFilterCount =
    params.genres.length + (params.format ? 1 : 0) + (params.mood ? 1 : 0) +
    (params.minPriceCents !== null ? 1 : 0) + (params.maxPriceCents !== null ? 1 : 0) +
    (params.inStockOnly ? 1 : 0);

  function applyPrice(which: 'min' | 'max', value: string) {
    const cents = value.trim() === '' ? null : Math.round(Number(value) * 100);
    if (cents !== null && (!Number.isFinite(cents) || cents < 0)) return;
    if (which === 'min') update({ minPriceCents: cents });
    else update({ maxPriceCents: cents });
  }

  return (
    <main className="container section">
      <header className="page-head">
        <h1>The Catalogue</h1>
        <p className="muted">Every filter lives in the URL — copy the link, share the shelf.</p>
      </header>

      <div className="catalog-layout">
        <button type="button" className="btn btn-secondary catalog-filter-toggle" onClick={() => setFiltersOpen((o) => !o)} aria-expanded={filtersOpen}>
          <SlidersHorizontal size={16} aria-hidden="true" /> Filters {activeFilterCount > 0 && <span className="chip-count">{activeFilterCount}</span>}
        </button>

        <aside className={`filters ${filtersOpen ? 'open' : ''}`} aria-label="Book filters">
          <div className="field">
            <label htmlFor="catalog-search"><Search size={14} aria-hidden="true" /> Search title, author, ISBN</label>
            <input
              id="catalog-search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="e.g. orchard, Chen, 978-1-…"
            />
          </div>

          <fieldset className="filter-group">
            <legend>Genre</legend>
            <div className="chip-wrap">
              {GENRES.map((g) => (
                <button
                  key={g}
                  type="button"
                  className={`chip ${params.genres.includes(g) ? 'active' : ''}`}
                  aria-pressed={params.genres.includes(g)}
                  onClick={() => update({ genres: toggleGenre(params.genres, g) })}
                >
                  {g}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="filter-group">
            <legend>Format</legend>
            <div className="chip-wrap">
              <button type="button" className={`chip ${params.format === '' ? 'active' : ''}`} aria-pressed={params.format === ''} onClick={() => update({ format: '' })}>Any</button>
              {FORMATS.map((f) => (
                <button
                  key={f} type="button"
                  className={`chip ${params.format === f ? 'active' : ''}`}
                  aria-pressed={params.format === f}
                  onClick={() => update({ format: params.format === f ? '' : f })}
                >
                  {f}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="filter-group">
            <legend>Mood / Pace</legend>
            <div className="chip-wrap">
              <button type="button" className={`chip ${params.mood === '' ? 'active' : ''}`} aria-pressed={params.mood === ''} onClick={() => update({ mood: '' })}>Any</button>
              {MOODS.map((m) => (
                <button
                  key={m} type="button"
                  className={`chip ${params.mood === m ? 'active' : ''}`}
                  aria-pressed={params.mood === m}
                  onClick={() => update({ mood: params.mood === m ? '' : m })}
                >
                  {m}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="filter-group">
            <legend>Price range (USD)</legend>
            <div className="price-inputs">
              <label>
                <span className="sr-only">Minimum price</span>
                <input type="number" min="0" step="1" inputMode="decimal" placeholder="Min" value={minDollars}
                  onChange={(e) => setMinDollars(e.target.value)} onBlur={() => applyPrice('min', minDollars)} />
              </label>
              <span aria-hidden="true">–</span>
              <label>
                <span className="sr-only">Maximum price</span>
                <input type="number" min="0" step="1" inputMode="decimal" placeholder="Max" value={maxDollars}
                  onChange={(e) => setMaxDollars(e.target.value)} onBlur={() => applyPrice('max', maxDollars)} />
              </label>
            </div>
          </fieldset>

          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={params.inStockOnly}
              onChange={(e) => update({ inStockOnly: e.target.checked })}
            />
            In stock only
          </label>

          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setSearchInput('');
              setMinDollars('');
              setMaxDollars('');
              setSearchParams(serializeCatalogParams(DEFAULT_CATALOG_PARAMS), { replace: true });
            }}
          >
            <RotateCcw size={15} aria-hidden="true" /> Clear all filters
          </button>
        </aside>

        <section aria-label="Catalogue results">
          <div className="results-bar">
            <p className="muted" aria-live="polite">
              {data ? `${data.total} book${data.total === 1 ? '' : 's'} found` : 'Loading…'}
            </p>
            <label className="sort-label">
              Sort
              <select value={params.sort} onChange={(e) => update({ sort: e.target.value })} aria-label="Sort books">
                {SORT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </label>
          </div>

          {error ? (
            <ErrorState message={error} onRetry={() => setReloadKey((k) => k + 1)} />
          ) : data === null ? (
            <SkeletonGrid count={9} />
          ) : data.items.length === 0 ? (
            <EmptyState
              title="No books match those filters"
              body="Try widening the price range or clearing a genre or two — the right book is here somewhere."
              action={<button type="button" className="btn btn-secondary" onClick={() => setSearchParams('', { replace: true })}>Clear filters</button>}
            />
          ) : (
            <>
              <div className="book-grid">
                {data.items.map((b) => <BookCard key={b.id} book={b} />)}
              </div>
              {data.pages > 1 && (
                <nav className="pagination" aria-label="Catalogue pages">
                  <button type="button" className="btn btn-secondary" disabled={params.page <= 1} onClick={() => update({ page: params.page - 1 })}>Previous</button>
                  {Array.from({ length: data.pages }).map((_, i) => (
                    <button
                      key={i}
                      type="button"
                      className={`page-btn ${params.page === i + 1 ? 'active' : ''}`}
                      aria-current={params.page === i + 1 ? 'page' : undefined}
                      onClick={() => update({ page: i + 1 })}
                    >
                      {i + 1}
                    </button>
                  ))}
                  <button type="button" className="btn btn-secondary" disabled={params.page >= data.pages} onClick={() => update({ page: params.page + 1 })}>Next</button>
                </nav>
              )}
            </>
          )}
        </section>
      </div>
    </main>
  );
}
