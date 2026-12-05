'use client';
import { type CSSProperties, type KeyboardEvent, type PointerEvent, useState } from 'react';
import { Check } from 'lucide-react';
import { normalizeHex, toneClass, wheelHex, wheelHue } from '../lib/color';
import { useI18n } from './i18n';
// 36 stops (every 10°) are enough for the ring to look continuous; the picked color is always computed exactly with wheelHex.
const RING = `conic-gradient(${Array.from({ length: 37 }, (_, i) => `${wheelHex(i * 10)} ${i * 10}deg`).join(',')})`;
type Props = { value: string | null; onChange: (color: string | null) => void; reset?: { color: string; label: string }; label?: string };
// Hue is the angle from 12 o'clock, clockwise. Any hue on the ring can be picked by pointer or keyboard, or any color typed as hex.
export function ColorWheel({ value, onChange, reset, label: labelProp }: Props) {
  const { t: { colorWheel: t } } = useI18n(); const label = labelProp ?? t.defaultLabel;
  const [draft, setDraft] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const hue = value ? wheelHue(value) : null;
  function pick(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const angle = Math.atan2(event.clientX - (box.left + box.width / 2), (box.top + box.height / 2) - event.clientY) * 180 / Math.PI;
    setDraft(null); onChange(wheelHex((Math.round(angle) + 360) % 360));
  }
  function step(event: KeyboardEvent<HTMLDivElement>) {
    const delta = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
    if (delta === undefined && event.key !== 'Home') return;
    event.preventDefault(); setDraft(null);
    onChange(wheelHex(event.key === 'Home' ? 0 : (hue ?? 0) + delta! * (event.shiftKey ? 15 : 1)));
  }
  function type(text: string) {
    setDraft(text);
    // Commit only complete six-digit values while typing, so "#1e4" is not read as "#11ee44" mid-word.
    const color = normalizeHex(text); if (color && text.trim().replace(/^#/, '').length === 6) onChange(color);
  }
  function commit() { if (draft !== null) { const color = normalizeHex(draft); if (color) onChange(color); } setDraft(null); }
  const shown = draft ?? (value || '');
  const invalid = draft !== null && draft.trim() !== '' && !normalizeHex(draft);
  return <div className="color-picker">
    <div className="color-wheel">
      <div className={`color-ring ${dragging ? 'dragging' : ''}`} style={{ background: RING }} role="slider" tabIndex={0} aria-label={t.hueLabel(label)} aria-valuemin={0} aria-valuemax={359} aria-valuenow={hue ?? undefined} aria-valuetext={value ? `${hue === null ? t.gray : `${hue}°`} · ${value}` : reset?.label}
        onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); setDragging(true); pick(e); }} onPointerMove={e => { if (dragging) pick(e); }} onPointerUp={() => setDragging(false)} onPointerCancel={() => setDragging(false)} onKeyDown={step}/>
      {hue !== null && <span className="color-thumb" style={{ '--angle': `${hue}deg`, background: value! } as CSSProperties} aria-hidden="true"/>}
      {reset
        ? <button type="button" className="color-center color-reset" aria-pressed={value === null} onClick={() => { setDraft(null); onChange(null); }}><span className={`color-dot ${toneClass(reset.color)}`}/>{reset.label}{value === null && <Check size={12}/>}</button>
        : <span className="color-center" aria-hidden="true"><span className="color-dot big" style={{ background: value || undefined }}/></span>}
    </div>
    <label className="hex-field"><span>HEX</span><span className="hex-input"><span className={`color-dot ${!value && reset ? toneClass(reset.color) : ''}`} style={{ background: value || undefined }}/><input value={shown} placeholder={reset && value === null ? reset.label : '#1e4fd1'} onChange={e => type(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); commit(); } }} maxLength={7} spellCheck={false} autoComplete="off" aria-invalid={invalid} aria-label={`${label} em hexadecimal`}/></span></label>
    {invalid && <small className="hex-error" role="alert">{t.hexHint}</small>}
  </div>;
}
