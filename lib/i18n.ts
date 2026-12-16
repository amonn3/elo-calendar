export type Locale='pt'|'en'|'es';
export const LOCALES:readonly Locale[]=['pt','en','es'];
// English is the default for everyone; only a choice made in the language select changes it.
export const DEFAULT_LOCALE:Locale='en';
export const LOCALE_COOKIE='elo-locale';
export const LOCALE_MAX_AGE=60*60*24*365;
// Each option names its language in that language, so anyone can find their own.
export const LOCALE_NAMES:Record<Locale,string>={pt:'Português',en:'English',es:'Español'};
// Dates keep the Brazilian calendar conventions the app was built around only in Portuguese; the other languages use their usual regional format.
export const INTL_LOCALE:Record<Locale,string>={pt:'pt-BR',en:'en-US',es:'es-ES'};
export function parseLocale(value:string|null|undefined):Locale|null{return value==='pt'||value==='en'||value==='es'?value:null;}
export function localeCookie(locale:Locale){return `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=${LOCALE_MAX_AGE}; SameSite=Lax`;}
// Without a saved choice, follow the browser's Accept-Language (highest q first), falling back to Portuguese.
export function negotiateLocale(acceptLanguage:string|null|undefined):Locale{
 const ranked=(acceptLanguage||'').split(',').map((part,i)=>{const [tag,...params]=part.trim().split(';');const q=params.map(p=>p.trim()).find(p=>p.startsWith('q='));return {lang:tag.trim().toLowerCase().split('-')[0],q:q?Number(q.slice(2)):1,i};})
  .filter(r=>r.lang&&Number.isFinite(r.q)&&r.q>0).sort((a,b)=>b.q-a.q||a.i-b.i);
 for(const r of ranked){const locale=parseLocale(r.lang);if(locale)return locale;}
 return DEFAULT_LOCALE;
}
export function cookieValue(cookieHeader:string|null|undefined,name:string){
 for(const part of (cookieHeader||'').split(';')){const [key,...value]=part.trim().split('=');if(key===name)return value.join('=');}
 return undefined;
}
// The saved choice from the language select, or English when there is none. The browser language is not consulted.
export function resolveLocale(saved:string|null|undefined):Locale{return parseLocale(saved)??DEFAULT_LOCALE;}
export function requestLocale(request:Pick<Request,'headers'>):Locale{
 return resolveLocale(cookieValue(request.headers.get('cookie'),LOCALE_COOKIE));
}
