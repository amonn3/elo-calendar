'use client';
import { Languages } from 'lucide-react';
import { LOCALES, LOCALE_NAMES, parseLocale } from '../lib/i18n';
import { useI18n } from './i18n';
export function LanguageSelect(){
 const {locale,t,setLocale}=useI18n();
 return <label className="language-select" title={t.language.label}><Languages size={14} aria-hidden="true"/><select aria-label={t.language.label} value={locale} onChange={e=>{const next=parseLocale(e.target.value);if(next)setLocale(next);}}>{LOCALES.map(l=><option key={l} value={l} lang={l}>{LOCALE_NAMES[l]}</option>)}</select></label>;
}
