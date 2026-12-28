import { useEffect } from 'react';
import { Link, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import { Footer, Header } from './components/Header';
import { CartDrawer } from './components/CartDrawer';
import { HomePage } from './pages/Home';
import { CatalogPage } from './pages/Catalog';
import { BookDetailPage } from './pages/BookDetail';
import { CartPage } from './pages/CartPage';
import { CheckoutPage } from './pages/Checkout';
import { LoginPage, RegisterPage } from './pages/AuthPages';
import { AccountPage } from './pages/Account';
import { ReceiptPage } from './pages/ReceiptPage';
import { AdminPage } from './pages/Admin';
import { EmptyState } from './components/shared';

function ScrollToTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) {
      // Shelves load asynchronously on Home, so retry briefly for the anchor.
      const timer = window.setTimeout(() => {
        document.querySelector(hash)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 250);
      return () => window.clearTimeout(timer);
    }
    window.scrollTo({ top: 0 });
  }, [pathname, hash]);
  return null;
}

export default function App() {
  return (
    <AuthProvider>
      <CartProvider>
        <ScrollToTop />
        <Header />
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/books" element={<CatalogPage />} />
          <Route path="/books/:slug" element={<BookDetailPage />} />
          <Route path="/cart" element={<CartPage />} />
          <Route path="/checkout" element={<CheckoutPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/account" element={<AccountPage />} />
          <Route path="/orders/:orderNumber/receipt" element={<ReceiptPage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route
            path="*"
            element={
              <main className="container section">
                <EmptyState
                  title="That shelf doesn't exist"
                  body="The page you asked for isn't in the catalogue. The books, however, are lovely."
                  action={<Link to="/books" className="btn btn-primary">Browse books</Link>}
                />
              </main>
            }
          />
        </Routes>
        <Footer />
        <CartDrawer />
      </CartProvider>
    </AuthProvider>
  );
}
