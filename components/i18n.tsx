'use client';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { INTL_LOCALE, type Locale, localeCookie } from '../lib/i18n';
import { messages, type Messages } from '../lib/messages';
type I18n={locale:Locale;t:Messages;intl:string;setLocale:(locale:Locale)=>void};
const I18nContext=createContext<I18n|null>(null);
// The layout resolves the locale on the server (cookie, then Accept-Language), so the first render is already in the right language.
export function I18nProvider({locale:initial,children}:{locale:Locale;children:ReactNode}){
 const [locale,setCurrent]=useState(initial);const router=useRouter();
 function setLocale(next:Locale){
  setCurrent(next);document.cookie=localeCookie(next);document.documentElement.lang=INTL_LOCALE[next];
  // Server-rendered text (page titles, the privacy policy) follows on the next server render.
  router.refresh();
 }
 return <I18nContext.Provider value={{locale,t:messages[locale],intl:INTL_LOCALE[locale],setLocale}}>{children}</I18nContext.Provider>;
}
export function useI18n(){const value=useContext(I18nContext);if(!value)throw new Error('useI18n must be used inside I18nProvider.');return value;}
