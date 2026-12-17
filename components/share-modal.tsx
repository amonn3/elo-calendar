'use client';
import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Link2, LoaderCircle, Send, ShieldCheck, Trash2 } from 'lucide-react';
import type { Account } from '../lib/calendar';
import { dateFromKey } from '../lib/calendar';
import { MAX_ROLLING_DAYS, ROLLING_DAYS, SHARE_DURATIONS, shiftDateKey } from '../lib/free-slots';
import { useI18n } from './i18n';
import { Select } from './select';
export type CalendlyStatus = { configured: boolean; connected: boolean; name: string; email: string };
type Api = <T>(url: string, init?: RequestInit) => Promise<T>;
type BookingLink = { id: string; url: string; title: string; duration: number; dateFrom: string; dateTo: string; workStart: string; workEnd: string; accountId: string; requireApproval?: boolean; rollingDays?: number };
type Mode = 'elo' | 'calendly';
const jsonInit = (method: string, data?: unknown): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, ...(data === undefined ? {} : { body: JSON.stringify(data) }) });
// Both modes share the same window (days and hours) and free-slot rules; the elo link also lets the owner choose the calendar that receives the event.
export function ShareModal({ api, calendly, setCalendly, accounts, userName, today, onToast }: { api: Api; calendly: CalendlyStatus; setCalendly: (value: CalendlyStatus) => void; accounts: Account[]; userName: string; today: string; onToast: (message: string) => void }) {
  const { t: { share: t }, intl } = useI18n();
  const writable = accounts.filter(a => a.writable && !a.hidden);
  const [mode, setMode] = useState<Mode>('elo');
  const [form, setForm] = useState({ title: t.defaultName(userName.split(' ')[0]), duration: 30, dateFrom: today, dateTo: shiftDateKey(today, 6), workStart: '09:00', workEnd: '18:00', weekdaysOnly: true, accountId: writable[0]?.id ?? '', requireApproval: false, rolling: false, rollingDays: ROLLING_DAYS });
  const [result, setResult] = useState<{ url: string; summary: string } | null>(null);
  const [links, setLinks] = useState<BookingLink[]>([]);
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [calendlyFailed, setCalendlyFailed] = useState(false);
  const short = (key: string) => dateFromKey(key).toLocaleDateString(intl, { day: '2-digit', month: '2-digit' });
  useEffect(() => { let active = true; api<{ links: BookingLink[] }>('/api/booking-links').then(r => { if (active) setLinks(r.links); }).catch(() => {}); return () => { active = false; }; }, [api]);
  async function create(target: Mode) {
    setBusy(true); setError(''); setCalendlyFailed(false);
    try {
      if (target === 'elo') {
        const { rolling: isRolling, rollingDays, ...fixed } = form;
        const created = await api<{ id: string; url: string }>('/api/booking-links', jsonInit('POST', isRolling ? { ...fixed, rolling: true, rollingDays } : fixed));
        setResult({ url: created.url, summary: t.eloCreated }); setMode('elo');
        api<{ links: BookingLink[] }>('/api/booking-links').then(r => setLinks(r.links)).catch(() => {});
      } else {
        const created = await api<{ url: string; slots: number; from: string; to: string }>('/api/calendly/share', jsonInit('POST', form));
        setResult({ url: created.url, summary: t.created(created.slots, short(created.from), short(created.to)) });
      }
    } catch (e) { setError(e instanceof Error ? e.message : t.failed); if (target === 'calendly') setCalendlyFailed(true); }
    finally { setBusy(false); }
  }
  async function copy(url: string) { try { await navigator.clipboard.writeText(url); onToast(t.copied); } catch { setError(t.copyFailed); } }
  async function connectCalendly() { setBusy(true); setError(''); try { const { url } = await api<{ url: string }>('/api/calendly', { method: 'POST' }); window.location.assign(url); } catch (e) { setError(e instanceof Error ? e.message : t.connectFailed); setBusy(false); } }
  async function disconnectCalendly() { setBusy(true); setError(''); try { await api('/api/calendly', { method: 'DELETE' }); setCalendly({ ...calendly, connected: false, name: '', email: '' }); onToast(t.disconnected); } catch (e) { setError(e instanceof Error ? e.message : t.disconnectFailed); } finally { setBusy(false); } }
  async function revoke(link: BookingLink) { try { await api(`/api/booking-links/${encodeURIComponent(link.id)}`, { method: 'DELETE' }); setLinks(v => v.filter(l => l.id !== link.id)); onToast(t.revoked); } catch (e) { setError(e instanceof Error ? e.message : t.revokeFailed); } }
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => { setForm(f => ({ ...f, [key]: value })); setResult(null); };
  // A date left empty (cleared with Backspace) goes back to today when the field loses focus.
  const restoreDate = (key: 'dateFrom' | 'dateTo', value: string) => { if (!value) set(key, key === 'dateTo' && form.dateFrom > today ? form.dateFrom : today); };
  const canCreate = mode === 'elo' ? Boolean(form.accountId) : calendly.connected;
  // Only elo links can roll: a Calendly link is a snapshot of the slots taken when it is created.
  const rolling = mode === 'elo' && form.rolling;
  // A permanent link is usually public, so it starts with approval on; the owner can still turn it off.
  const setRolling = (value: boolean) => { setForm(f => ({ ...f, rolling: value, requireApproval: value })); setResult(null); };
  return <>
    <div className="modal-icon purple"><Send size={22}/></div><h2 id="modal-title">{t.title}</h2><p className="modal-description">{t.intro}</p>
    <div className="login-tabs share-modes" role="group" aria-label={t.modeLabel}>{(['elo', 'calendly'] as const).map(m => <button key={m} type="button" aria-pressed={mode === m} className={mode === m ? 'selected' : ''} disabled={busy} onClick={() => { setMode(m); setResult(null); setError(''); setCalendlyFailed(false); }}>{m === 'elo' ? t.modeElo : t.modeCalendly}</button>)}</div>
    {result ? <div className="share-result" role="status"><p><Check size={15}/> {result.summary}</p><input readOnly value={result.url} aria-label={t.linkName} onFocus={e => e.currentTarget.select()}/><div className="modal-actions"><button type="button" className="outline-button" onClick={() => setResult(null)}>{t.another}</button><a className="outline-button" href={result.url} target="_blank" rel="noreferrer"><ExternalLink size={15}/> {t.open}</a><button type="button" className="primary-button" onClick={() => copy(result.url)}><Copy size={15}/> {t.copy}</button></div></div>
    : <form onSubmit={e => { e.preventDefault(); create(mode); }}>
      {mode === 'calendly' && !calendly.configured && <div className="demo-note"><ShieldCheck size={16}/><span>{t.notConfigured}</span></div>}
      {mode === 'calendly' && calendly.configured && !calendly.connected && <div className="share-calendly"><p>{t.connectText}</p><button type="button" className="primary-button" disabled={busy} onClick={connectCalendly}>{busy ? <LoaderCircle className="spin" size={15}/> : <Link2 size={15}/>} {t.connect}</button></div>}
      {mode === 'calendly' && calendly.connected && <div className="share-calendly connected"><span><Check size={14}/> {t.connectedAs(calendly.email)}</span><button type="button" className="text-button" disabled={busy} onClick={disconnectCalendly}>{t.disconnect}</button></div>}
      {(mode === 'elo' || calendly.connected) && <fieldset disabled={busy} className="event-fields">
        <label>{t.linkName}<input value={form.title} onChange={e => set('title', e.target.value)} maxLength={60} required/></label>
        {mode === 'elo' && <div className="login-tabs share-modes share-window" role="group" aria-label={t.windowKind}>{([false, true] as const).map(value => <button key={String(value)} type="button" aria-pressed={form.rolling === value} className={form.rolling === value ? 'selected' : ''} onClick={() => setRolling(value)}>{value ? t.rollingWindow : t.fixedWindow}</button>)}</div>}
        <div className="share-row"><label>{t.duration}<Select label={t.duration} value={form.duration} onChange={d => set('duration', d)} options={SHARE_DURATIONS.map(d => ({ value: d as number, label: t.minutes(d) }))}/></label>
          {rolling ? <label>{t.rollingDays}<input type="number" required min={1} max={MAX_ROLLING_DAYS} step={1} value={form.rollingDays} onChange={e => set('rollingDays', e.target.valueAsNumber)} onBlur={() => { if (!Number.isInteger(form.rollingDays) || form.rollingDays < 1) set('rollingDays', ROLLING_DAYS); }}/></label> : <>
          <label>{t.dateFrom}<input type="date" required min={today} value={form.dateFrom} onChange={e => set('dateFrom', e.target.value)} onBlur={e => restoreDate('dateFrom', e.target.value)}/></label>
          <label>{t.dateTo}<input type="date" required min={form.dateFrom || today} max={shiftDateKey(form.dateFrom, 30) || undefined} value={form.dateTo} onChange={e => set('dateTo', e.target.value)} onBlur={e => restoreDate('dateTo', e.target.value)}/></label></>}</div>
        {rolling && <p className="share-hint">{t.rollingHint(Number.isInteger(form.rollingDays) ? form.rollingDays : ROLLING_DAYS)}</p>}
        <div className="share-row"><label>{t.workStart}<input type="time" required step={900} value={form.workStart} onChange={e => set('workStart', e.target.value)}/></label>
          <label>{t.workEnd}<input type="time" required step={900} value={form.workEnd} onChange={e => set('workEnd', e.target.value)}/></label>
          <label className="check-row"><input type="checkbox" checked={form.weekdaysOnly} onChange={e => set('weekdaysOnly', e.target.checked)}/> {t.weekdaysOnly}</label></div>
        {mode === 'elo' ? (writable.length ? <label>{t.destination}<Select label={t.destination} value={form.accountId} onChange={id => set('accountId', id)} options={writable.map(a => ({ value: a.id, label: `${a.name} — ${a.email}` }))}/></label> : <p className="form-error">{t.noWritable}</p>)
          : <p className="share-hint">{t.calendlyDestination}</p>}
        {/* Calendly confirms bookings on its own side, so approval exists only for elo links. */}
        {mode === 'elo' && <><label className="check-row"><input type="checkbox" checked={form.requireApproval} onChange={e => set('requireApproval', e.target.checked)}/> {t.requireApproval}</label><p className="share-hint">{t.requireApprovalHint}</p></>}
      </fieldset>}
      {mode === 'elo' && <div className="demo-note"><ShieldCheck size={16}/><span>{t.eloIntro}</span></div>}
      {/* Only the Calendly link is a snapshot; the elo link recalculates free time on every visit. */}
      {mode === 'calendly' && calendly.connected && <div className="demo-note"><ShieldCheck size={16}/><span>{t.note}</span></div>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="modal-actions">
        {calendlyFailed && <button type="button" className="outline-button" disabled={busy || !form.accountId} onClick={() => create('elo')}>{t.fallback}</button>}
        {(mode === 'elo' || calendly.connected) && <button className="primary-button" type="submit" disabled={busy || !canCreate}>{busy ? <LoaderCircle className="spin" size={16}/> : <Check size={16}/>} {busy ? t.creating : t.create}</button>}
      </div>
    </form>}
    {links.length > 0 && <section className="share-links"><h3>{t.yourLinks}</h3>{links.map(l => <div key={l.id} className="share-link"><span><strong>{l.title}</strong><small>{l.rollingDays ? t.rollingSummary(l.rollingDays, l.workStart, l.workEnd) : t.linkSummary(short(l.dateFrom), short(l.dateTo), l.workStart, l.workEnd)} · {t.minutes(l.duration)}{l.requireApproval ? ` · ${t.withApproval}` : ''}</small></span><button type="button" className="icon-button" aria-label={t.copyLink(l.title)} onClick={() => copy(l.url)}><Copy size={14}/></button><button type="button" className="icon-button" aria-label={t.revoke(l.title)} onClick={() => revoke(l)}><Trash2 size={14}/></button></div>)}</section>}
  </>;
}
