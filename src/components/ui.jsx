/** Small UI kit used across Advarix Studio. */
import { useEffect } from 'react';
import { X, Loader2 } from 'lucide-react';

export function Modal({ open, onClose, title, children, footer, wide = false }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60" onMouseDown={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className={`card w-full ${wide ? 'max-w-3xl' : 'max-w-lg'} max-h-[90vh] flex flex-col shadow-2xl`} onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3 border-b border-line">
          <h2 className="font-semibold">{title}</h2>
          <button className="btn-icon" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
        {footer && <div className="px-5 py-3 border-t border-line flex justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
}

export function Spinner({ size = 16, className = '' }) {
  return <Loader2 size={size} className={`animate-spin ${className}`} />;
}

export function Slider({ label, value, min = 0, max = 100, step = 1, onChange, onCommit, suffix = '', format }) {
  return (
    <label className="block">
      <div className="flex justify-between text-xs text-muted mb-1">
        <span>{label}</span>
        <span className="tabular-nums text-ink/80">{format ? format(value) : `${Math.round(value * 100) / 100}${suffix}`}</span>
      </div>
      <input
        type="range"
        className="w-full"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        onMouseUp={onCommit}
        onTouchEnd={onCommit}
        onKeyUp={onCommit}
        aria-label={label}
      />
    </label>
  );
}

export function Toggle({ checked, onChange, label }) {
  return (
    <label className="flex items-center justify-between gap-3 text-sm cursor-pointer select-none">
      <span>{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-5 w-9 rounded-full transition ${checked ? 'bg-brand' : 'bg-line'}`}
      >
        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition ${checked ? 'left-[18px]' : 'left-0.5'}`} />
      </button>
    </label>
  );
}

export function Select({ value, onChange, options, label, className = '' }) {
  return (
    <label className={`block ${className}`}>
      {label && <span className="label">{label}</span>}
      <select className="input" value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? null : e.target.value)}>
        {options.map((o) => (
          <option key={String(o.value)} value={o.value ?? ''} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Field({ label, children }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
    </label>
  );
}

export function Empty({ icon: Icon, title, children, action }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-6 text-muted">
      {Icon && <Icon size={36} className="mb-3 opacity-70" />}
      <div className="font-medium text-ink mb-1">{title}</div>
      <div className="text-sm max-w-sm">{children}</div>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Toast({ toast }) {
  if (!toast) return null;
  const color = toast.kind === 'error' ? 'bg-danger' : toast.kind === 'success' ? 'bg-ok' : 'bg-panel2 border border-line';
  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[60]" role="status" aria-live="polite">
      <div className={`${color} text-sm px-4 py-2 rounded-lg shadow-xl max-w-[90vw]`}>{toast.message}</div>
    </div>
  );
}

export function Logo({ className = 'h-7' }) {
  return (
    <span className={`inline-flex items-center gap-2 font-extrabold tracking-tight ${className}`}>
      <svg viewBox="0 0 64 64" className="h-full w-auto" aria-hidden="true">
        <defs>
          <linearGradient id="lg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#7c5cff" />
            <stop offset="1" stopColor="#ff5c8a" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="14" fill="url(#lg)" />
        <path d="M24 18l24 14-24 14z" fill="#fff" />
      </svg>
      <span>
        Advarix <span className="text-transparent bg-clip-text bg-gradient-to-r from-brand to-brand2">Studio</span>
      </span>
    </span>
  );
}
