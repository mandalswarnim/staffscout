"use client";
import { useEffect, useId, useRef } from "react";
import { IconClose } from "./icons.tsx";

// A side sheet on a computer and a full-screen sheet on a phone. It is a native modal <dialog>,
// so focus stays inside, Escape closes it and the page behind can't be reached.
type Props = { open: boolean; onClose: () => void; title: string; sub?: React.ReactNode; footer?: React.ReactNode; children: React.ReactNode };

export default function Sheet({ open, onClose, title, sub, footer, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby={`${id}-h`}
      onClose={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      {open && (
        <div className="sheet__in">
          <header className="sheet__head">
            <div>
              <h2 id={`${id}-h`}>{title}</h2>
              {sub && <p className="sheet__sub">{sub}</p>}
            </div>
            <button type="button" className="button button--plain sheet__x" onClick={onClose}>
              <IconClose /> Close
            </button>
          </header>
          <div className="sheet__body">{children}</div>
          {footer && <footer className="sheet__foot">{footer}</footer>}
        </div>
      )}
    </dialog>
  );
}
