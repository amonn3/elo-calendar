'use client';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Check, ChevronDown, Languages } from 'lucide-react';
import { LOCALES, LOCALE_NAMES, type Locale } from '../lib/i18n';
import { useI18n } from './i18n';
// A menu drawn by elo, like the rest of the interface, instead of the browser's native select popup.
export function LanguageSelect(){
 const {locale,t,setLocale}=useI18n();
 const [open,setOpen]=useState(false);const [active,setActive]=useState(0);
 const root=useRef<HTMLDivElement>(null);const trigger=useRef<HTMLButtonElement>(null);const options=useRef<(HTMLLIElement|null)[]>([]);
 // The highlighted option keeps the focus while the menu is open, so screen readers announce it.
 useEffect(()=>{if(open)options.current[active]?.focus();},[open,active]);
 // A press anywhere outside the menu closes it, like the other popovers.
 useEffect(()=>{if(!open)return;const outside=(e:PointerEvent)=>{if(!root.current?.contains(e.target as Node))setOpen(false);};document.addEventListener('pointerdown',outside);return()=>document.removeEventListener('pointerdown',outside);},[open]);
 function show(index=LOCALES.indexOf(locale)){setActive(index);setOpen(true);}
 function close(returnFocus=true){setOpen(false);if(returnFocus)trigger.current?.focus();}
 function choose(next:Locale){close();if(next!==locale)setLocale(next);}
 function onTriggerKey(e:KeyboardEvent){
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();show(e.key==='ArrowUp'?LOCALES.length-1:LOCALES.indexOf(locale));}
 }
 function onMenuKey(e:KeyboardEvent){
  const last=LOCALES.length-1;
  if(e.key==='ArrowDown'){e.preventDefault();setActive(i=>i===last?0:i+1);}
  else if(e.key==='ArrowUp'){e.preventDefault();setActive(i=>i===0?last:i-1);}
  else if(e.key==='Home'){e.preventDefault();setActive(0);}
  else if(e.key==='End'){e.preventDefault();setActive(last);}
  else if(e.key==='Enter'||e.key===' '){e.preventDefault();choose(LOCALES[active]);}
  else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();}
  else if(e.key==='Tab')close(false);
 }
 return <div ref={root} className="language-select">
  <button ref={trigger} type="button" className="language-select-trigger" aria-haspopup="listbox" aria-expanded={open} aria-label={`${t.language.label}: ${LOCALE_NAMES[locale]}`} title={t.language.label} onClick={()=>open?close():show()} onKeyDown={onTriggerKey}><Languages size={14} aria-hidden="true"/><span>{LOCALE_NAMES[locale]}</span><ChevronDown size={13} aria-hidden="true" className="language-select-chevron"/></button>
  {open&&<ul className="language-menu" role="listbox" aria-label={t.language.label} onKeyDown={onMenuKey}>{LOCALES.map((l,i)=><li key={l} ref={el=>{options.current[i]=el;}} role="option" aria-selected={l===locale} lang={l} tabIndex={i===active?0:-1} className={i===active?'active':''} onMouseEnter={()=>setActive(i)} onClick={()=>choose(l)}><span>{LOCALE_NAMES[l]}</span>{l===locale&&<Check size={14} aria-hidden="true"/>}</li>)}</ul>}
 </div>;
}
