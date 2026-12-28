import { useEffect, useRef } from 'react';

/** Esc-to-close, initial focus, and focus restoration for dialogs/drawers. */
export function useDialogFocus(open: boolean, onClose: () => void) {
  const restoreTo = useRef<HTMLElement | null>(null);
  const firstFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    restoreTo.current = document.activeElement as HTMLElement | null;
    const timer = window.setTimeout(() => {
      (firstFocusRef.current ?? document.querySelector<HTMLElement>('[data-autofocus]'))?.focus();
    }, 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', onKey);
      restoreTo.current?.focus?.();
    };
  }, [open, onClose]);

  return firstFocusRef;
}
