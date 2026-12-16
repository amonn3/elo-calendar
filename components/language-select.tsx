'use client';
import { useState } from 'react';
import { Check, ChevronDown, Languages } from 'lucide-react';
import { LOCALES, LOCALE_NAMES, type Locale } from '../lib/i18n';
import { useI18n } from './i18n';
// A menu drawn by elo, like the rest of the interface, instead of the browser's native select popup.
export function LanguageSelect(){
 const {locale,t,setLocale}=useI18n();
 const [open,setOpen]=useState(false);
 function choose(next:Locale){setOpen(false);if(next!==locale)setLocale(next);}
 return <div className="language-select">
  <button type="button" className="language-select-trigger" aria-haspopup="listbox" aria-expanded={open} aria-label={`${t.language.label}: ${LOCALE_NAMES[locale]}`} title={t.language.label} onClick={()=>setOpen(v=>!v)}><Languages size={14} aria-hidden="true"/><span>{LOCALE_NAMES[locale]}</span><ChevronDown size={13} aria-hidden="true" className="language-select-chevron"/></button>
  {open&&<ul className="language-menu" role="listbox" aria-label={t.language.label}>{LOCALES.map(l=><li key={l} role="option" aria-selected={l===locale} lang={l} tabIndex={-1} onClick={()=>choose(l)}><span>{LOCALE_NAMES[l]}</span>{l===locale&&<Check size={14} aria-hidden="true"/>}</li>)}</ul>}
 </div>;
}
