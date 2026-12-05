import type { Metadata } from 'next';
import { cookies, headers } from 'next/headers';
import { I18nProvider } from '../components/i18n';
import { INTL_LOCALE, LOCALE_COOKIE, type Locale, negotiateLocale, parseLocale } from '../lib/i18n';
import { messages } from '../lib/messages';
import { THEME_COOKIE, THEME_MAX_AGE, parseTheme } from '../lib/theme';
import './globals.css';
// Like the theme: a saved choice wins; without one, follow the browser (Accept-Language), falling back to Portuguese.
async function currentLocale():Promise<Locale>{return parseLocale((await cookies()).get(LOCALE_COOKIE)?.value)??negotiateLocale((await headers()).get('accept-language'));}
export async function generateMetadata():Promise<Metadata>{const {meta}=messages[await currentLocale()];return { title: meta.title, description: meta.description, icons: { icon: '/favicon.svg' } };}
// Without a saved cookie, follow the system preference. A choice saved by older versions in localStorage is migrated to the cookie.
const systemTheme=`(function(){var d=document.documentElement;try{var t=localStorage.getItem('elo-theme');if(t==='dark'||t==='light'){document.cookie='${THEME_COOKIE}='+t+'; Path=/; Max-Age=${THEME_MAX_AGE}; SameSite=Lax';localStorage.removeItem('elo-theme');}else{t=window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';}d.dataset.theme=t;}catch(e){d.dataset.theme='light';}})();`;
export default async function RootLayout({children}: Readonly<{children: React.ReactNode}>) {
 const theme=parseTheme((await cookies()).get(THEME_COOKIE)?.value);const locale=await currentLocale();
 return <html lang={INTL_LOCALE[locale]} data-theme={theme??undefined} suppressHydrationWarning><head>{!theme&&<script dangerouslySetInnerHTML={{__html: systemTheme}}/>}</head><body><I18nProvider locale={locale}>{children}</I18nProvider></body></html>;
}
