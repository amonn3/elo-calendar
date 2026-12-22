'use client';
import { useCallback, useSyncExternalStore } from 'react';
// A collapsible panel keeps an explicit choice in localStorage; without one, it starts collapsed on screens matching `narrow`.
function collapsedStore(key:string,narrow:string){
 const event=`${key}-change`;
 const stored=()=>{try{const v=localStorage.getItem(key);return v==='collapsed'||v==='expanded'?v:null;}catch{return null;}};
 const subscribe=(onChange:()=>void)=>{const media=window.matchMedia(narrow);media.addEventListener('change',onChange);window.addEventListener('storage',onChange);window.addEventListener(event,onChange);return()=>{media.removeEventListener('change',onChange);window.removeEventListener('storage',onChange);window.removeEventListener(event,onChange);};};
 const isCollapsed=()=>{const v=stored();return v?v==='collapsed':window.matchMedia(narrow).matches;};
 const serverCollapsed=()=>false;
 return function useCollapsed(){
  const collapsed=useSyncExternalStore(subscribe,isCollapsed,serverCollapsed);
  const toggle=useCallback(()=>{try{localStorage.setItem(key,isCollapsed()?'expanded':'collapsed');}catch{}window.dispatchEvent(new Event(event));},[]);
  return [collapsed,toggle] as const;
 };
}
// The sidebar collapses to an icon rail; screens up to 1250px start collapsed.
export const useSidebarCollapsed=collapsedStore('elo-sidebar','(max-width:1250px)');
// The day panel on the right hides so the grid takes the full width; screens up to 1080px start without it. Phones never show it.
export const useDayPanelCollapsed=collapsedStore('elo-day-panel','(max-width:1080px)');
