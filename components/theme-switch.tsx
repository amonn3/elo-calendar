'use client';
import { useSyncExternalStore } from 'react';
import { Moon, Sun } from 'lucide-react';
import { themeCookie } from '../lib/theme';
// The theme lives on <html data-theme>, set before hydration by the layout; the switch subscribes to it instead of copying it into state.
const subscribe=(onChange:()=>void)=>{const observer=new MutationObserver(onChange);observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});return()=>observer.disconnect();};
const isDark=()=>document.documentElement.dataset.theme==='dark';
const serverDark=()=>false;
export function ThemeSwitch(){
 const dark=useSyncExternalStore(subscribe,isDark,serverDark);
 function toggle(){const theme=dark?'light':'dark';document.documentElement.dataset.theme=theme;document.cookie=themeCookie(theme);try{localStorage.removeItem('elo-theme');}catch{}}
 return <button type="button" className="theme-switch" role="switch" aria-checked={dark} aria-label="Modo escuro" title={dark?'Ativar tema claro':'Ativar tema escuro'} onClick={toggle}><Sun size={13}/><Moon size={13}/><span className="theme-switch-thumb"/></button>;
}
