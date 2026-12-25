import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Loader2, X } from 'lucide-react';

export default function ConfirmModal({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger', // 'danger' | 'primary'
  requireText = '',
  requireTextLabel = '',
  busy = false,
  children,
}) {
  const [typedText, setTypedText] = useState('');

  useEffect(() => {
    if (isOpen) setTypedText('');
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, busy, onClose]);

  if (!isOpen) return null;

  const textMatches = !requireText || typedText.trim() === requireText;
  const confirmBtnClass =
    variant === 'danger'
      ? 'bg-red-600 hover:bg-red-700 text-white'
      : 'bg-primary hover:bg-primaryHover text-white';

  return createPortal(
    <div
      className="fixed inset-0 z-[9200] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div
        className="absolute inset-0 bg-slate-950/50 dark:bg-black/70 backdrop-blur-sm"
        onClick={() => !busy && onClose()}
      />

      <div className="relative z-10 w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-2xl animate-[fadeInScale_0.18s_ease]">
        <button
          type="button"
          onClick={() => !busy && onClose()}
          disabled={busy}
          aria-label="Close dialog"
          className="absolute right-4 top-4 rounded-lg p-1.5 text-textMuted hover:bg-surfaceElevated hover:text-foreground transition-colors disabled:opacity-50"
        >
          <X size={16} />
        </button>

        <div className="flex items-start gap-3.5 mb-4">
          {variant === 'danger' && (
            <div className="w-10 h-10 rounded-xl bg-red-500/12 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
              <AlertTriangle size={20} />
            </div>
          )}
          <div className="min-w-0 pr-6">
            <h3 id="confirm-modal-title" className="text-lg font-bold text-foreground">
              {title}
            </h3>
            {description && (
              <p className="text-xs sm:text-sm text-textMuted mt-1 leading-relaxed">
                {description}
              </p>
            )}
          </div>
        </div>

        {children && <div className="mb-4">{children}</div>}

        {requireText && (
          <div className="mb-5">
            <label className="block text-xs font-medium text-textSecondary mb-1.5">
              {requireTextLabel || `Type ${requireText} to confirm`}
            </label>
            <input
              type="text"
              value={typedText}
              onChange={(e) => setTypedText(e.target.value)}
              placeholder={requireText}
              disabled={busy}
              className="w-full rounded-xl border border-border bg-canvas px-3.5 py-2 text-sm text-foreground placeholder:text-textMuted focus:border-red-500 focus:bg-surface focus:outline-none"
            />
          </div>
        )}

        <div className="flex flex-col-reverse sm:flex-row justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="px-4 py-2.5 rounded-xl border border-border text-sm font-medium text-foreground hover:bg-surfaceElevated transition-colors disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy || !textMatches}
            className={`px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2 ${confirmBtnClass}`}
          >
            {busy && <Loader2 size={15} className="animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

