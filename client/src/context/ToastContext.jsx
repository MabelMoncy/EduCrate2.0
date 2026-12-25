import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    ({ type = 'info', title = '', message, duration = 4000 }) => {
      if (!message) return;
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setToasts((prev) => [...prev.slice(-3), { id, type, title, message }]);
      if (duration > 0) {
        window.setTimeout(() => dismiss(id), duration);
      }
    },
    [dismiss]
  );

  const toast = useMemo(
    () => ({
      success: (message, title = '') => pushToast({ type: 'success', title, message }),
      error: (message, title = '') => pushToast({ type: 'error', title, message, duration: 5500 }),
      info: (message, title = '') => pushToast({ type: 'info', title, message }),
      dismiss,
    }),
    [pushToast, dismiss]
  );

  return (
    <ToastContext.Provider value={toast}>
      {children}
      {typeof document !== 'undefined' &&
        toasts.length > 0 &&
        createPortal(
          <div
            aria-live="polite"
            className="fixed bottom-4 right-4 z-[9500] flex flex-col gap-2.5 w-[calc(100vw-2rem)] max-w-sm pointer-events-none"
          >
            {toasts.map((item) => {
              const Icon =
                item.type === 'success'
                  ? CheckCircle2
                  : item.type === 'error'
                  ? AlertCircle
                  : Info;
              const style =
                item.type === 'success'
                  ? 'border-emerald-500/30 bg-surface text-foreground'
                  : item.type === 'error'
                  ? 'border-red-500/30 bg-surface text-foreground'
                  : 'border-primary/30 bg-surface text-foreground';
              const iconColor =
                item.type === 'success'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : item.type === 'error'
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-primaryText';

              return (
                <div
                  key={item.id}
                  role="status"
                  className={`pointer-events-auto flex items-start gap-3 rounded-xl border p-3.5 shadow-xl animate-[fadeInScale_0.18s_ease] ${style}`}
                >
                  <Icon size={18} className={`mt-0.5 shrink-0 ${iconColor}`} />
                  <div className="flex-1 min-w-0">
                    {item.title && (
                      <p className="text-xs font-semibold text-foreground">{item.title}</p>
                    )}
                    <p className="text-xs text-textSecondary leading-relaxed break-words">
                      {item.message}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => dismiss(item.id)}
                    aria-label="Dismiss notification"
                    className="p-1 rounded-lg text-textMuted hover:text-foreground hover:bg-surfaceElevated transition-colors shrink-0"
                  >
                    <X size={14} />
                  </button>
                </div>
              );
            })}
          </div>,
          document.body
        )}
    </ToastContext.Provider>
  );
}

export const useToast = () => {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used inside ToastProvider');
  }
  return ctx;
};

