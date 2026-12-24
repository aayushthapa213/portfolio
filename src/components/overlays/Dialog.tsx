import { useEffect, useRef } from 'react';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface Props {
  titleId: string;
  onClose: () => void;
  /** Where focus goes when the dialog closes. */
  returnFocus: () => HTMLElement | null;
  children: React.ReactNode;
}

/** Modal dialog: focus moves in, Tab is trapped, Esc closes, focus returns. The caller makes the background inert. */
export function Dialog({ titleId, onClose, returnFocus, children }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const latest = useRef({ onClose, returnFocus });
  useEffect(() => {
    latest.current = { onClose, returnFocus };
  });

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    root.current?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        latest.current.onClose();
        return;
      }
      if (e.key !== 'Tab' || !root.current) return;
      const items = [...root.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      const active = document.activeElement;
      const outside = !root.current.contains(active);
      if (e.shiftKey && (outside || active === root.current || active === first)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (outside || active === last)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);

    return () => {
      document.removeEventListener('keydown', onKey);
      document.documentElement.style.overflow = overflow;
      const fallback = opener?.isConnected && opener !== document.body ? opener : null;
      (latest.current.returnFocus() ?? fallback)?.focus();
    };
  }, []);

  return (
    <div className="scrim theme-graphite" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={root} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} className="panel">
        <div className="sticky top-0 flex justify-end bg-void p-3">
          <button type="button" className="btn" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="px-5 pb-10 sm:px-10">{children}</div>
      </div>
    </div>
  );
}
