'use client';
import { useSyncExternalStore } from 'react';
import { Moon, Sun } from 'lucide-react';
import { themeCookie } from '../lib/theme';
import { useI18n } from './i18n';
// The theme lives on <html data-theme>, set before hydration by the layout; the switch subscribes to it instead of copying it into state.
const subscribe=(onChange:()=>void)=>{const observer=new MutationObserver(onChange);observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});return()=>observer.disconnect();};
const isDark=()=>document.documentElement.dataset.theme==='dark';
const serverDark=()=>false;
export function ThemeSwitch(){
 const dark=useSyncExternalStore(subscribe,isDark,serverDark);const {t}=useI18n();
 function toggle(){const theme=dark?'light':'dark';document.documentElement.dataset.theme=theme;document.cookie=themeCookie(theme);try{localStorage.removeItem('elo-theme');}catch{}}
 return <button type="button" className="theme-switch" role="switch" aria-checked={dark} aria-label={t.theme.label} title={dark?t.theme.toLight:t.theme.toDark} onClick={toggle}><Sun size={13}/><Moon size={13}/><span className="theme-switch-thumb"/></button>;
}
