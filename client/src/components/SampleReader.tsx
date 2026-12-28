import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useDialogFocus } from './modalFocus';
import type { Book } from '../types';

const PARAS_PER_PAGE = 2;

export function SampleReader({ book, open, onClose }: { book: Book; open: boolean; onClose: () => void }) {
  const [page, setPage] = useState(0);
  const closeRef = useDialogFocus(open, onClose);

  const paragraphs = useMemo(
    () => book.sampleExcerpt.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean),
    [book.sampleExcerpt],
  );
  const pages = useMemo(() => {
    const out: string[][] = [];
    for (let i = 0; i < paragraphs.length; i += PARAS_PER_PAGE) out.push(paragraphs.slice(i, i + PARAS_PER_PAGE));
    return out.length ? out : [['No sample excerpt is available for this title yet.']];
  }, [paragraphs]);

  if (!open) return null;
  const current = Math.min(page, pages.length - 1);

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <div
        className="sample-reader"
        role="dialog"
        aria-modal="true"
        aria-label={`Reading sample of ${book.title}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawer-head">
          <div>
            <h2 className="sample-title">{book.title}</h2>
            <p className="muted small">Reading sample · {book.author}</p>
          </div>
          <button
            type="button" className="icon-btn" onClick={onClose} aria-label="Close reading sample"
            ref={closeRef as React.RefObject<HTMLButtonElement>}
          >
            <X size={20} />
          </button>
        </div>
        <div className="sample-body" aria-live="polite">
          {pages[current].map((para, i) => <p key={i}>{para}</p>)}
        </div>
        <div className="sample-nav">
          <button type="button" className="btn btn-secondary" disabled={current === 0} onClick={() => setPage(current - 1)}>
            <ChevronLeft size={16} aria-hidden="true" /> Previous
          </button>
          <span className="muted">Page {current + 1} of {pages.length}</span>
          <button type="button" className="btn btn-secondary" disabled={current >= pages.length - 1} onClick={() => setPage(current + 1)}>
            Next <ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>
        <p className="muted small center">End of sample — the rest of the book is even better in print.</p>
      </div>
    </div>
  );
}
