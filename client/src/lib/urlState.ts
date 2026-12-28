export interface CatalogParams {
  q: string;
  genres: string[];
  format: string;
  mood: string;
  minPriceCents: number | null;
  maxPriceCents: number | null;
  inStockOnly: boolean;
  sort: string;
  page: number;
  shelf: string;
}

export const DEFAULT_CATALOG_PARAMS: CatalogParams = {
  q: '',
  genres: [],
  format: '',
  mood: '',
  minPriceCents: null,
  maxPriceCents: null,
  inStockOnly: false,
  sort: 'featured',
  page: 1,
  shelf: '',
};

const SORTS = ['featured', 'price-asc', 'price-desc', 'rating', 'newest'];
const FORMATS = ['Hardcover', 'Paperback', 'E-Book'];

function parseNonNegativeInt(value: string | null): number | null {
  if (!value) return null;
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 ? n : null;
}

export function parseCatalogParams(input: URLSearchParams | string): CatalogParams {
  const params = input instanceof URLSearchParams ? input : new URLSearchParams(input);
  const sortRaw = params.get('sort') ?? 'featured';
  const pageRaw = Number(params.get('page') ?? '1');
  const formatRaw = params.get('format') ?? '';
  return {
    q: params.get('q') ?? '',
    genres: (params.get('genre') ?? '').split(',').map((g) => g.trim()).filter(Boolean),
    format: FORMATS.includes(formatRaw) ? formatRaw : '',
    mood: params.get('mood') ?? '',
    minPriceCents: parseNonNegativeInt(params.get('minPrice')),
    maxPriceCents: parseNonNegativeInt(params.get('maxPrice')),
    inStockOnly: params.get('inStock') === 'true',
    sort: SORTS.includes(sortRaw) ? sortRaw : 'featured',
    page: Number.isInteger(pageRaw) && pageRaw >= 1 ? pageRaw : 1,
    shelf: params.get('shelf') ?? '',
  };
}

/** Serialize params, omitting defaults so URLs stay clean and shareable. */
export function serializeCatalogParams(p: CatalogParams): URLSearchParams {
  const params = new URLSearchParams();
  if (p.q.trim()) params.set('q', p.q.trim());
  if (p.genres.length) params.set('genre', p.genres.join(','));
  if (p.format) params.set('format', p.format);
  if (p.mood) params.set('mood', p.mood);
  if (p.minPriceCents !== null) params.set('minPrice', String(p.minPriceCents));
  if (p.maxPriceCents !== null) params.set('maxPrice', String(p.maxPriceCents));
  if (p.inStockOnly) params.set('inStock', 'true');
  if (p.sort !== 'featured') params.set('sort', p.sort);
  if (p.page > 1) params.set('page', String(p.page));
  if (p.shelf) params.set('shelf', p.shelf);
  return params;
}

export function toggleGenre(genres: string[], genre: string): string[] {
  return genres.includes(genre) ? genres.filter((g) => g !== genre) : [...genres, genre];
}
