import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import ToastContext from './ToastContext';
import './Toast.css';

const EXIT_DURATION = 180;

const toastIcons = {
  success: CheckCircle2,
  error: AlertCircle,
  warning: AlertTriangle,
  info: Info
};

function ToastItem({ item, onDismiss }) {
  const Icon = toastIcons[item.type];

  return (
    <article
      className={`toast toast-${item.type}${item.exiting ? ' toast-exiting' : ''}`}
      style={{ '--toast-duration': `${item.duration}ms` }}
      role={item.type === 'error' || item.type === 'warning' ? 'alert' : 'status'}
      aria-live={item.type === 'error' || item.type === 'warning' ? 'assertive' : 'polite'}
    >
      <span className="toast-indicator" aria-hidden="true" />
      <span className="toast-icon" aria-hidden="true"><Icon size={19} strokeWidth={2} /></span>
      <div className="toast-copy">
        <strong>{item.title}</strong>
        {item.description && <p>{item.description}</p>}
      </div>
      <button
        className="toast-close"
        type="button"
        aria-label="Dismiss notification"
        onClick={() => onDismiss(item.id)}
      >
        <X size={15} />
      </button>
      <span className="toast-progress" aria-hidden="true" />
    </article>
  );
}

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const nextId = useRef(0);
  const timers = useRef(new Map());
  const lastShown = useRef(new Map());

  const dismiss = useCallback(id => {
    setItems(current => current.map(item => (
      item.id === id ? { ...item, exiting: true } : item
    )));
    const activeTimers = timers.current.get(id) || {};
    clearTimeout(activeTimers.dismiss);
    clearTimeout(activeTimers.remove);
    const remove = setTimeout(() => {
      setItems(current => current.filter(item => item.id !== id));
      timers.current.delete(id);
    }, EXIT_DURATION);
    timers.current.set(id, { ...activeTimers, remove });
  }, []);

  const addToast = useCallback((type, title, description = '', options = {}) => {
    const safeTitle = String(title || '').trim();
    const safeDescription = String(description || '').trim();
    if (!safeTitle) return null;

    const signature = `${type}\0${safeTitle}\0${safeDescription}`;
    const now = Date.now();
    if (now - (lastShown.current.get(signature) || 0) < 900) return null;
    lastShown.current.set(signature, now);

    const duration = Math.max(1000, Number(options.duration) || 4000);
    const id = ++nextId.current;
    setItems(current => [...current, {
      id,
      type,
      title: safeTitle,
      description: safeDescription,
      duration,
      exiting: false
    }]);
    const dismissTimer = setTimeout(() => dismiss(id), duration);
    timers.current.set(id, { dismiss: dismissTimer });
    return id;
  }, [dismiss]);

  useEffect(() => () => {
    for (const activeTimers of timers.current.values()) {
      clearTimeout(activeTimers.dismiss);
      clearTimeout(activeTimers.remove);
    }
  }, []);

  const api = useMemo(() => ({
    success: (title, description, options) => addToast('success', title, description, options),
    error: (title, description, options) => addToast('error', title, description, options),
    warning: (title, description, options) => addToast('warning', title, description, options),
    info: (title, description, options) => addToast('info', title, description, options),
    dismiss
  }), [addToast, dismiss]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toast-viewport" aria-label="Notifications">
        {items.map(item => <ToastItem key={item.id} item={item} onDismiss={dismiss} />)}
      </div>
    </ToastContext.Provider>
  );
}