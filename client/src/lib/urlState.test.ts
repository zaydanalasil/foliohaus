import { describe, expect, it } from 'vitest';
import { DEFAULT_CATALOG_PARAMS, parseCatalogParams, serializeCatalogParams, toggleGenre } from './urlState';

describe('catalogue URL state', () => {
  it('parses known params and ignores invalid ones', () => {
    const p = parseCatalogParams('q=harbor&genre=Fiction,Essays&format=Paperback&minPrice=1000&inStock=true&sort=price-asc&page=2&bogus=1');
    expect(p.q).toBe('harbor');
    expect(p.genres).toEqual(['Fiction', 'Essays']);
    expect(p.format).toBe('Paperback');
    expect(p.minPriceCents).toBe(1000);
    expect(p.inStockOnly).toBe(true);
    expect(p.sort).toBe('price-asc');
    expect(p.page).toBe(2);
  });

  it('falls back to defaults for bogus sort/format/page', () => {
    const p = parseCatalogParams('sort=haxx&format=Scroll&page=-3');
    expect(p.sort).toBe('featured');
    expect(p.format).toBe('');
    expect(p.page).toBe(1);
  });

  it('serializes omitting defaults, and round-trips', () => {
    expect(serializeCatalogParams(DEFAULT_CATALOG_PARAMS).toString()).toBe('');
    const params = { ...DEFAULT_CATALOG_PARAMS, q: 'orchard', genres: ['Fiction'], page: 3, sort: 'rating', inStockOnly: true };
    const roundTripped = parseCatalogParams(serializeCatalogParams(params));
    expect(roundTripped).toEqual(params);
  });

  it('round-trips the shelf slug and rejects bogus pages', () => {
    const params = { ...DEFAULT_CATALOG_PARAMS, shelf: 'quiet-rainy-day-fiction' };
    expect(serializeCatalogParams(params).get('shelf')).toBe('quiet-rainy-day-fiction');
    expect(parseCatalogParams(serializeCatalogParams(params)).shelf).toBe('quiet-rainy-day-fiction');
    expect(parseCatalogParams('page=abc').page).toBe(1);
    expect(parseCatalogParams('shelf=').shelf).toBe('');
  });

  it('toggles genres', () => {
    expect(toggleGenre([], 'Fiction')).toEqual(['Fiction']);
    expect(toggleGenre(['Fiction'], 'Fiction')).toEqual([]);
  });
});
