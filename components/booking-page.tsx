'use client';
import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, CalendarDays, CalendarPlus, Check, Clock3, Globe2, Link2, LoaderCircle } from 'lucide-react';
import type { PublicBooking } from '../lib/server/booking';
import type { Slot } from '../lib/free-slots';
import { dateFromKey } from '../lib/calendar';
import { useI18n } from './i18n';
import { LanguageSelect } from './language-select';
import { ThemeSwitch } from './theme-switch';
// While the page stays open it reads the free slots again, so a rolling link moves to the next day and slots taken meanwhile leave the list.
const REFRESH_MS = 5 * 60_000;
export function BookingPage({token,data}:{token:string;data:PublicBooking}){
 const {t:{booking:t,common},intl}=useI18n();
 const [slots,setSlots]=useState(data.status==='ok'?data.slots:[]);const [selected,setSelected]=useState<Slot|null>(null);
 const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [done,setDone]=useState<(Slot&{invited?:string;pending?:boolean})|null>(null);
 const longDate=(key:string)=>dateFromKey(key).toLocaleDateString(intl,{weekday:'long',day:'numeric',month:'long'});
 const days=[...new Set(slots.map(s=>s.date))];
 const refresh=useCallback(async()=>{
  try{const response=await fetch(`/api/book/${encodeURIComponent(token)}`,{cache:'no-store'});const result=await response.json() as PublicBooking;if(result.status==='ok')setSlots(result.slots);}catch{/* keeps the slots already shown */}
 },[token]);
 // The visitor may be filling in the form: the list is refreshed only while it is on screen, and a slot that is gone is refused on booking anyway.
 useEffect(()=>{
  if(data.status!=='ok'||selected||done)return;
  const timer=setInterval(refresh,REFRESH_MS);const onVisible=()=>{if(document.visibilityState==='visible')refresh();};
  document.addEventListener('visibilitychange',onVisible);
  return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',onVisible);};
 },[data.status,selected,done,refresh]);
 // After a booking the visitor can go back to the free slots, read again so the slot just taken is gone.
 const another=()=>{setDone(null);setSelected(null);setError('');if(done)setSlots(v=>v.filter(s=>!(s.date===done.date&&s.start===done.start)));refresh();};
 async function submit(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();if(!selected)return;setBusy(true);setError('');const values=new FormData(e.currentTarget);
  try{
   const response=await fetch(`/api/book/${encodeURIComponent(token)}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({date:selected.date,start:selected.start,name:values.get('name'),email:values.get('email'),note:values.get('note')})});
   const result=await response.json();
   if(response.status===409){setSlots(v=>v.filter(s=>s!==selected));setSelected(null);}
   if(!response.ok)throw new Error(result.error||t.failed);
   setDone({...selected,invited:result.invited?String(values.get('email')):undefined,pending:Boolean(result.pending)});
  }catch(err){setError(err instanceof Error?err.message:t.failed);}finally{setBusy(false);}
 }
 return <main className="booking-page"><header className="booking-header"><div className="brand"><span className="brand-mark"><Link2 size={22}/></span><span>elo<span className="brand-period">.</span></span></div><div className="login-theme"><LanguageSelect/><ThemeSwitch/></div></header>
  <section className="booking-card">
   {data.status!=='ok'?<><div className="modal-icon purple"><CalendarDays size={23}/></div><p className="booking-message" role="alert">{data.status==='gone'?t.gone:data.status==='limited'?t.limited:t.error}</p></>
   :done?<><div className="modal-icon purple"><Check size={23}/></div><h1>{done.pending?t.pendingTitle:t.doneTitle}</h1><p className="booking-message" role="status">{done.pending?t.pending(data.status==='ok'?data.owner:'',t.selected(longDate(done.date),done.start,done.end)):t.done(t.selected(longDate(done.date),done.start,done.end))}</p>{done.invited&&<p className="booking-message">{t.invited(done.invited)}</p>}<button type="button" className="outline-button booking-another" onClick={another}><CalendarPlus size={15}/> {t.bookAnother}</button></>
   :<><div className="eyebrow">{data.owner.toUpperCase()}</div><h1>{data.title}</h1><p className="booking-intro">{t.intro(data.owner,data.duration)}</p><p className="booking-zone"><Globe2 size={13}/> {t.timezone}</p>
    {!selected?(slots.length?<div className="booking-days" aria-label={t.pick}>{days.map(day=><section key={day}><h2>{longDate(day)}</h2><div className="booking-slots">{slots.filter(s=>s.date===day).map(s=><button type="button" key={s.start} onClick={()=>{setSelected(s);setError('');}}>{s.start}</button>)}</div></section>)}</div>:<p className="booking-message">{t.noSlots}</p>)
    :<form onSubmit={submit} className="booking-form"><div className="booking-selected"><Clock3 size={15}/><strong>{t.selected(longDate(selected.date),selected.start,selected.end)}</strong><button type="button" className="text-button" disabled={busy} onClick={()=>setSelected(null)}>{t.change}</button></div>
     <label htmlFor="booking-name">{t.name}<input id="booking-name" name="name" autoComplete="name" required minLength={2} maxLength={80} disabled={busy}/></label>
     <label htmlFor="booking-email">{t.email}<input id="booking-email" name="email" type="email" autoComplete="email" required maxLength={254} disabled={busy}/></label>
     <label htmlFor="booking-note">{t.note} <span className="optional">{t.optional}</span><textarea id="booking-note" name="note" maxLength={1000} placeholder={t.notePlaceholder} disabled={busy}/></label>
     {error&&<p className="form-error" role="alert">{error}</p>}
     <button className="primary-button full-width" type="submit" disabled={busy}>{busy?<><LoaderCircle className="spin" size={16}/> {t.confirming}</>:<>{t.confirm} <ArrowRight size={16}/></>}</button></form>}
    {!selected&&error&&<p className="form-error" role="alert">{error}</p>}</>}
  </section><footer className="booking-footer">{t.poweredBy} · {common.tagline}</footer></main>;
}
