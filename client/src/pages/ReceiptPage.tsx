import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Printer } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api, ApiClientError } from '../lib/api';
import { Receipt } from '../components/Receipt';
import { ErrorState } from '../components/shared';
import type { Order } from '../types';

/**
 * Printable receipt page: /orders/:orderNumber/receipt
 * @media print hides everything except .print-receipt (see index.css).
 */
export function ReceiptPage() {
  const { orderNumber = '' } = useParams();
  const { user, ready } = useAuth();
  const navigate = useNavigate();
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(async () => {
    if (!user) return;
    setError('');
    try {
      const data = await api<Order>(`/orders/${orderNumber}`);
      setOrder(data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not load this receipt.');
    }
  }, [user, orderNumber]);

  useEffect(() => {
    if (ready && !user) navigate(`/login?from=/orders/${orderNumber}/receipt`, { replace: true });
  }, [ready, user, navigate, orderNumber]);

  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  if (!ready || !user) {
    return (
      <main className="container section">
        <div className="skeleton skeleton-line wide" aria-busy="true" aria-label="Loading receipt" />
      </main>
    );
  }

  return (
    <main className="container section">
      <p>
        <Link to="/account" className="link-btn"><ArrowLeft size={15} aria-hidden="true" /> Back to your account</Link>
      </p>
      {error ? (
        <ErrorState message={error} onRetry={() => setReloadKey((k) => k + 1)} />
      ) : order === null ? (
        <div className="skeleton skeleton-cover-large" aria-busy="true" aria-label="Loading receipt" />
      ) : (
        <>
          <div className="section-head">
            <h1>Receipt <span className="mono">{order.orderNumber}</span></h1>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => window.print()}>
              <Printer size={15} aria-hidden="true" /> Print receipt
            </button>
          </div>
          <p className="muted small">Use print to save a clean invoice copy — everything else on the page is hidden by the print stylesheet.</p>
          <Receipt order={order} />
        </>
      )}
    </main>
  );
}
