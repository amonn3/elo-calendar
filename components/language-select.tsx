'use client';
import { Languages } from 'lucide-react';
import { LOCALES, LOCALE_NAMES } from '../lib/i18n';
import { useI18n } from './i18n';
import { Select } from './select';
// Each language is listed by its own name and marked with its lang, so anyone can find theirs.
// The pill sits in page headers (login, booking); the field variant fits forms such as the profile.
export function LanguageSelect({variant='pill'}:{variant?:'pill'|'field'}){
 const {locale,t,setLocale}=useI18n();
 return <Select variant={variant} className="language-select" label={t.language.label} value={locale} onChange={setLocale} icon={variant==='pill'?<Languages size={14} aria-hidden="true"/>:undefined} options={LOCALES.map(l=>({value:l,label:LOCALE_NAMES[l],lang:l}))}/>;
}
