import { type ReactNode, useEffect, useRef } from 'react';
import { Icon } from './icons';

interface SheetProps {
  readonly title: string;
  readonly subtitle?: string;
  readonly open: boolean;
  readonly onClose: () => void;
  /** Shown next to the close button. */
  readonly action?: ReactNode;
  readonly children: ReactNode;
}

/** A modal panel over the window. Its content exists only while it is open. */
export function Sheet({ title, subtitle, open, onClose, action, children }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!open) {
      ref.current?.close();
      return;
    }
    ref.current?.showModal();
    // Otherwise the browser picks the first button, whatever it does, and marks it.
    const sheet = ref.current;
    (sheet?.querySelector<HTMLElement>('[data-initial-focus]') ?? sheet?.querySelector('h2'))?.focus();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      // The dialog itself is only hit outside its content: on the backdrop.
      onClick={(event) => event.target === event.currentTarget && onClose()}
      aria-label={title}
    >
      {open && (
        <div className="sheet">
          <header>
            <div>
              <h2 tabIndex={-1}>{title}</h2>
              {subtitle && <p>{subtitle}</p>}
            </div>
            {action}
            {/* Not "Done": everything applies at once, so there is nothing to confirm. */}
            <button
              type="button"
              className="icon-button close"
              aria-label="Close"
              title="Close (Esc)"
              onClick={onClose}
            >
              <Icon name="close" />
            </button>
          </header>
          {children}
        </div>
      )}
    </dialog>
  );
}
