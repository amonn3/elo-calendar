'use client';
import { useCallback, useSyncExternalStore } from 'react';
// The sidebar collapses to an icon rail. An explicit choice is kept in localStorage; without one, screens up to 1250px start collapsed.
const KEY='elo-sidebar';const EVENT='elo-sidebar-change';const NARROW='(max-width:1250px)';
const stored=()=>{try{const v=localStorage.getItem(KEY);return v==='collapsed'||v==='expanded'?v:null;}catch{return null;}};
const subscribe=(onChange:()=>void)=>{const media=window.matchMedia(NARROW);media.addEventListener('change',onChange);window.addEventListener('storage',onChange);window.addEventListener(EVENT,onChange);return()=>{media.removeEventListener('change',onChange);window.removeEventListener('storage',onChange);window.removeEventListener(EVENT,onChange);};};
const isCollapsed=()=>{const v=stored();return v?v==='collapsed':window.matchMedia(NARROW).matches;};
const serverCollapsed=()=>false;
export function useSidebarCollapsed(){
 const collapsed=useSyncExternalStore(subscribe,isCollapsed,serverCollapsed);
 const toggle=useCallback(()=>{try{localStorage.setItem(KEY,isCollapsed()?'expanded':'collapsed');}catch{}window.dispatchEvent(new Event(EVENT));},[]);
 return [collapsed,toggle] as const;
}
