import type { Slot } from '../free-slots.ts';
// Free slots of each public link, kept briefly in memory so repeated visits do not re-read the owner's calendars every time.
// A booking always re-reads the calendars before writing, so a stale entry can never cause a double booking.
export const SLOT_CACHE_MS = 60_000;
const MAX_ENTRIES = 500;
const cache = new Map<string, { slots: Slot[]; expires: number }>();
export function cachedSlots(linkId: string, now = Date.now()) {
  const entry = cache.get(linkId);
  if (!entry) return null;
  if (entry.expires <= now) { cache.delete(linkId); return null; }
  return entry.slots;
}
export function cacheSlots(linkId: string, slots: Slot[], now = Date.now()) {
  // Map keeps insertion order, so the oldest entry is dropped first when the cache is full.
  if (!cache.has(linkId) && cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value!);
  cache.set(linkId, { slots, expires: now + SLOT_CACHE_MS });
}
export function forgetSlots(linkId: string) { cache.delete(linkId); }
