import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode,
} from 'react';
import { api } from '../lib/api';
import {
  capQuantity, computeTotals, subtotalCents as calcSubtotal, type PromoPreview, type ShippingMethod,
} from '../lib/cartMath';
import type { Book } from '../types';

export interface CartItem {
  bookId: number;
  slug: string;
  title: string;
  author: string;
  format: string;
  genre: string;
  coverTheme: string;
  priceCents: number;
  stock: number;
  quantity: number;
  saved: boolean;
}

const STORAGE_KEY = 'foliohaus-cart-v1';

interface CartState {
  items: CartItem[];
  drawerOpen: boolean;
  promo: PromoPreview | null;
  promoMessage: string;
  shippingMethod: ShippingMethod;
  setShippingMethod: (m: ShippingMethod) => void;
  openDrawer: () => void;
  closeDrawer: () => void;
  add: (book: Book, quantity?: number) => void;
  remove: (bookId: number) => void;
  setQuantity: (bookId: number, quantity: number) => void;
  toggleSaved: (bookId: number) => void;
  clear: () => void;
  applyPromo: (code: string) => Promise<void>;
  clearPromo: () => void;
  activeCount: number;
  subtotalCents: number;
  totals: ReturnType<typeof computeTotals>;
}

const CartContext = createContext<CartState | null>(null);

function loadInitial(): CartItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as CartItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>(loadInitial);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [promo, setPromo] = useState<PromoPreview | null>(null);
  const [promoMessage, setPromoMessage] = useState('');
  const [shippingMethod, setShippingMethodState] = useState<ShippingMethod>('Standard');
  const selfWrite = useRef(false);

  useEffect(() => {
    selfWrite.current = true;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch { /* storage unavailable */ }
  }, [items]);

  // Cross-tab sync via the `storage` event.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY) return;
      if (e.newValue === null) {
        if (!selfWrite.current) setItems([]);
        return;
      }
      try {
        const parsed = JSON.parse(e.newValue) as CartItem[];
        if (Array.isArray(parsed)) setItems(parsed);
      } catch { /* ignore malformed cross-tab payloads */ }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const openDrawer = useCallback(() => setDrawerOpen(true), []);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  const add = useCallback((book: Book, quantity = 1) => {
    setItems((prev) => {
      const existing = prev.find((i) => i.bookId === book.id);
      if (existing) {
        return prev.map((i) => (i.bookId === book.id
          ? { ...i, quantity: capQuantity(i.quantity + quantity, book.stock), saved: false, stock: book.stock }
          : i));
      }
      const capped = capQuantity(quantity, book.stock);
      if (capped === 0) return prev;
      return [...prev, {
        bookId: book.id, slug: book.slug, title: book.title, author: book.author,
        format: book.format, genre: book.genre, coverTheme: book.coverTheme,
        priceCents: book.priceCents, stock: book.stock, quantity: capped, saved: false,
      }];
    });
    setDrawerOpen(true);
  }, []);

  const remove = useCallback((bookId: number) => {
    setItems((prev) => prev.filter((i) => i.bookId !== bookId));
  }, []);

  const setQuantity = useCallback((bookId: number, quantity: number) => {
    setItems((prev) => prev.map((i) => {
      if (i.bookId !== bookId) return i;
      const capped = capQuantity(quantity, i.stock);
      return { ...i, quantity: capped };
    }).filter((i) => i.quantity > 0));
  }, []);

  const toggleSaved = useCallback((bookId: number) => {
    setItems((prev) => prev.map((i) => (i.bookId === bookId ? { ...i, saved: !i.saved } : i)));
  }, []);

  const clear = useCallback(() => {
    setItems([]);
    setPromo(null);
    setPromoMessage('');
  }, []);

  const setShippingMethod = useCallback((m: ShippingMethod) => setShippingMethodState(m), []);

  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  const applyPromo = useCallback(async (code: string) => {
    const subtotal = calcSubtotal(itemsRef.current);
    const res = await api<PromoPreview>('/promos/validate', {
      body: { code: code.trim().toUpperCase(), subtotalCents: subtotal },
      auth: false,
    });
    setPromo(res);
    setPromoMessage(res.discountCents > 0 ? `Discount applied: save $${(res.discountCents / 100).toFixed(2)}` : 'Free shipping applied.');
  }, []);

  const clearPromo = useCallback(() => {
    setPromo(null);
    setPromoMessage('');
  }, []);

  const value = useMemo<CartState>(() => {
    const subtotal = calcSubtotal(items);
    const totals = computeTotals(items, promo, shippingMethod);
    return {
      items, drawerOpen, promo, promoMessage, shippingMethod, setShippingMethod,
      openDrawer, closeDrawer, add, remove, setQuantity, toggleSaved, clear,
      applyPromo, clearPromo,
      activeCount: items.filter((i) => !i.saved).reduce((n, i) => n + i.quantity, 0),
      subtotalCents: subtotal,
      totals,
    };
  }, [items, drawerOpen, promo, promoMessage, shippingMethod, setShippingMethod, openDrawer, closeDrawer, add, remove, setQuantity, toggleSaved, clear, applyPromo, clearPromo]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartState {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside CartProvider');
  return ctx;
}
