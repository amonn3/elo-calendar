'use client';
import { useState } from 'react';
import { Check, Inbox, LoaderCircle, X } from 'lucide-react';
import { dateFromKey } from '../lib/calendar';
import { useI18n } from './i18n';
export type BookingRequest = { id: string; title: string; name: string; email: string; note: string; date: string; start: string; end: string };
type Api = <T>(url: string, init?: RequestInit) => Promise<T>;
// Bookings on links that require approval: shown when the owner opens elo and from the bell, answered one at a time.
export function RequestsModal({ api, requests, onAnswered, onReload, onClose }: { api: Api; requests: BookingRequest[]; onAnswered: (id: string, message: string, approved: boolean) => void; onReload: () => void; onClose: () => void }) {
  const { t: { requests: t }, intl } = useI18n();
  const [busy, setBusy] = useState(''); const [error, setError] = useState('');
  const longDate = (key: string) => dateFromKey(key).toLocaleDateString(intl, { weekday: 'long', day: 'numeric', month: 'long' });
  async function answer(r: BookingRequest, decision: 'approve' | 'reject') {
    setBusy(r.id); setError('');
    try {
      const result = await api<{ invited?: boolean }>(`/api/booking-requests/${encodeURIComponent(r.id)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ decision }) });
      onAnswered(r.id, decision === 'reject' ? t.rejected : result.invited ? t.approvedInvited(r.email) : t.approved, decision === 'approve');
    } catch (e) {
      setError(e instanceof Error ? e.message : t.failed);
      // A request that expired, or was discarded because the time was taken, leaves the list when it is read again.
      onReload();
    } finally { setBusy(''); }
  }
  return <>
    <div className="modal-icon purple"><Inbox size={22}/></div><h2 id="modal-title">{t.title}</h2>
    <p className="modal-description">{requests.length ? t.intro(requests.length) : t.empty}</p>
    <ul className="request-list">{requests.map(r => <li key={r.id} className="request-item">
      <div><strong>{r.name}</strong><small>{r.email}</small><span>{t.when(longDate(r.date), r.start, r.end)}</span><small>{t.via(r.title)}</small>{r.note && <p>{r.note}</p>}</div>
      <div className="request-actions"><button type="button" className="outline-button" disabled={Boolean(busy)} onClick={() => answer(r, 'reject')}><X size={15}/> {t.reject}</button><button type="button" className="primary-button" disabled={Boolean(busy)} onClick={() => answer(r, 'approve')}>{busy === r.id ? <LoaderCircle className="spin" size={15}/> : <Check size={15}/>} {t.approve}</button></div>
    </li>)}</ul>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="modal-actions"><button type="button" className="outline-button" onClick={onClose}>{t.later}</button></div>
  </>;
}
