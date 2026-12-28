export interface Book {
  id: number; slug: string; isbn: string; title: string; author: string; genre: string;
  format: string; mood: string; publisher: string; publicationYear: number; pages: number;
  priceCents: number; stock: number; description: string; sampleExcerpt: string;
  coverTheme: string; ratingAvg: number; ratingCount: number; isFeatured: boolean; createdAt: string;
}

export interface BookDetail extends Book {
  shelves: { slug: string; title: string }[];
  related: Book[];
}

export interface Shelf {
  id: number; slug: string; title: string; subtitle: string; description: string;
  accentColor: string; displayOrder: number; books: Book[];
}

export interface Review {
  id: number; bookId: number; userId: number; userName: string; rating: number;
  title: string; body: string; isVerifiedPurchase: boolean; createdAt: string;
}

export interface User {
  id: number; name: string; email: string; role: string; createdAt?: string;
}

export interface OrderItem {
  id: number; bookId: number; title: string; author: string; unitPriceCents: number; quantity: number;
}

export interface Order {
  id: number; orderNumber: string; userId: number; userEmail?: string; status: string;
  subtotalCents: number; discountCents: number; shippingCents: number; taxCents: number; totalCents: number;
  promoCode: string | null; shippingName: string; shippingAddress: string; shippingCity: string;
  shippingCountry: string; shippingMethod: string; trackingNumber: string | null; paymentRef: string | null;
  createdAt: string; updatedAt: string; items: OrderItem[];
}

export interface Promo {
  id: number; code: string; type: string; value: number; minSubtotalCents: number;
  maxUses: number | null; usedCount: number; expiresAt: string | null; isActive: boolean;
}

export interface Paged<T> {
  items: T[]; total: number; page: number; limit: number; pages: number;
}

export interface AdminStats {
  revenueCents: number; activeOrders: number; lowStockCount: number;
  totalCustomers: number; totalBooks: number;
  trend: { date: string; revenueCents: number; orders: number }[];
}

export const GENRES = ['Fiction', 'Non-Fiction', 'Technology', 'History', 'Science', 'Essays'];
export const MOODS = ['Fast-Paced', 'Reflective', 'Dense', 'Warm'];
export const FORMATS = ['Hardcover', 'Paperback', 'E-Book'];
export const ORDER_STATUSES = ['pending', 'processing', 'shipped', 'delivered', 'cancelled'];
