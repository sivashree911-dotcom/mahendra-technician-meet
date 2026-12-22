import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

/**
 * Accessible native <dialog> modal with Esc handling, top-layer rendering,
 * scroll containment, and progressive-enhancement light dismiss.
 */
export default function ModalDialog({
  open,
  onClose,
  titleId,
  title,
  maxWidthClass = 'max-w-lg',
  children,
}) {
  const dialogRef = useRef(null);
  const pressedOutsideRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const isOutside = (e, dialog) => {
    const rect = dialog.getBoundingClientRect();
    return (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    );
  };

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby={titleId}
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = '';
        onClose?.();
      }}
      onPointerDown={(e) => {
        const dialog = dialogRef.current;
        if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;
        pressedOutsideRef.current = isOutside(e, dialog);
      }}
      onPointerUp={(e) => {
        const dialog = dialogRef.current;
        if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;
        if (pressedOutsideRef.current && isOutside(e, dialog)) {
          dialog.close();
        }
        pressedOutsideRef.current = false;
      }}
      className={`w-[calc(100%-2rem)] ${maxWidthClass} max-h-[90vh] rounded-2xl bg-white p-0 shadow-2xl border border-slate-200 text-slate-900`}
    >
      <div className="flex items-center justify-between gap-4 border-b border-slate-100 px-5 py-4">
        <h1 id={titleId} className="text-lg font-bold text-slate-900 truncate">
          {title}
        </h1>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Close dialog"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition"
        >
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className="overflow-y-auto p-5">{children}</div>
    </dialog>
  );
}
