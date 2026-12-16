/** The conversation is remembered on this device only: the last 4 turns, until "Forget me". */
import type { Turn } from './client.ts';

const KEY = 'aj:chat';
export const KEEP = 8;

export function loadHistory(): Turn[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return (raw as Partial<Turn>[]).filter((t): t is Turn => (t?.role === 'user' || t?.role === 'assistant') && typeof t?.content === 'string').slice(-KEEP);
  } catch {
    return [];
  }
}

export function saveHistory(turns: readonly Turn[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(turns.slice(-KEEP)));
  } catch {
    /* private mode: the chat simply is not remembered */
  }
}

export function forgetHistory(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nothing was stored */
  }
}
