'use client';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Check, ChevronDown } from 'lucide-react';
export type SelectOption<T extends string | number> = { value: T; label: string; lang?: string };
type Variant = 'field' | 'compact' | 'pill';
// elo's own dropdown, used instead of the native <select> so the open menu follows the app's look in both themes.
// Inside a <label>, clicks in the menu cancel the label's activation, which would otherwise reopen the menu.
// It behaves like a listbox: arrows, Home, End, Enter or Space to pick, Escape to close, Tab or a click outside to leave.
export function Select<T extends string | number>({ value, options, onChange, label, variant = 'field', disabled = false, icon, className = '' }: { value: T; options: SelectOption<T>[]; onChange: (value: T) => void; label: string; variant?: Variant; disabled?: boolean; icon?: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false); const [active, setActive] = useState(0); const [above, setAbove] = useState(false);
  const root = useRef<HTMLDivElement>(null); const trigger = useRef<HTMLButtonElement>(null); const items = useRef<(HTMLLIElement | null)[]>([]);
  const selectedIndex = Math.max(0, options.findIndex(o => o.value === value)); const current = options[selectedIndex];
  // The highlighted option keeps the focus while the menu is open, so screen readers announce it.
  useEffect(() => { if (open) items.current[active]?.focus(); }, [open, active]);
  // A press anywhere outside the menu closes it, like the other popovers.
  useEffect(() => { if (!open) return; const outside = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); }; document.addEventListener('pointerdown', outside); return () => document.removeEventListener('pointerdown', outside); }, [open]);
  function show(index = selectedIndex) {
    if (disabled || !options.length) return;
    // Open upwards when the space below (inside a scrolling modal or the window) is too small for the menu.
    const box = trigger.current?.getBoundingClientRect(); const frame = trigger.current?.closest('.modal')?.getBoundingClientRect();
    const bottom = Math.min(window.innerHeight, frame?.bottom ?? Infinity); const needed = Math.min(options.length, 7) * 38 + 20;
    setAbove(Boolean(box && bottom - box.bottom < needed && box.top - (frame?.top ?? 0) > bottom - box.bottom));
    setActive(index); setOpen(true);
  }
  function close(returnFocus = true) { setOpen(false); if (returnFocus) trigger.current?.focus(); }
  function choose(index: number) { close(); const next = options[index]; if (next && next.value !== value) onChange(next.value); }
  function onTriggerKey(e: KeyboardEvent) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); show(e.key === 'ArrowUp' && !open ? options.length - 1 : selectedIndex); }
  }
  function onMenuKey(e: KeyboardEvent) {
    const last = options.length - 1;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(i => i === last ? 0 : i + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(i => i === 0 ? last : i - 1); }
    else if (e.key === 'Home') { e.preventDefault(); setActive(0); }
    else if (e.key === 'End') { e.preventDefault(); setActive(last); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(active); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'Tab') close(false);
  }
  return <div ref={root} className={`ui-select ${variant} ${className}`.trim()}>
    <button ref={trigger} type="button" className="ui-select-trigger" disabled={disabled} aria-haspopup="listbox" aria-expanded={open} aria-label={`${label}: ${current?.label ?? ''}`} onClick={() => open ? close() : show()} onKeyDown={onTriggerKey}>{icon}<span className="ui-select-value" lang={current?.lang}>{current?.label}</span><ChevronDown size={variant === 'field' ? 15 : 13} aria-hidden="true" className="ui-select-chevron"/></button>
    {open && <ul className={`ui-select-menu ${above ? 'above' : ''}`.trim()} role="listbox" aria-label={label} onKeyDown={onMenuKey} onClick={e => e.preventDefault()}>{options.map((o, i) => <li key={String(o.value)} ref={el => { items.current[i] = el; }} role="option" aria-selected={o.value === value} lang={o.lang} tabIndex={i === active ? 0 : -1} className={i === active ? 'active' : ''} onMouseEnter={() => setActive(i)} onClick={e => { e.preventDefault(); choose(i); }}><span>{o.label}</span>{o.value === value && <Check size={14} aria-hidden="true"/>}</li>)}</ul>}
  </div>;
}
