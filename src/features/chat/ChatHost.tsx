/**
 * Puts the chat on every screen. Anything can open it with `window.dispatchEvent(new Event('aj:open-chat'))`.
 * It shows its own "Talk to me" button unless the page already has one (marked data-open-chat). The panel loads on first use.
 */
import { lazy, Suspense, useEffect, useState } from 'react';
import { unlockVoice } from './voice.ts';

const TalkBar = lazy(() => import('./TalkBar.tsx'));
const ReplyBubble = lazy(() => import('../bubble/ReplyBubble.tsx').then((m) => ({ default: m.ReplyBubble })));

export const OPEN_CHAT = 'aj:open-chat';

function usePageHasOpener(where: string): boolean {
  const [has, setHas] = useState(false);
  useEffect(() => setHas(document.querySelector('[data-open-chat]') !== null), [where]);
  return has;
}

export function ChatHost({ place }: { place: 'home' | 'world' | 'page' }) {
  const [open, setOpen] = useState(false);
  const hasOpener = usePageHasOpener(place);
  useEffect(() => {
    const onOpen = () => {
      unlockVoice(); // the event is dispatched from a tap, so this is still inside it
      setOpen(true);
    };
    window.addEventListener(OPEN_CHAT, onOpen);
    return () => window.removeEventListener(OPEN_CHAT, onOpen);
  }, []);
  if (open)
    return (
      <Suspense fallback={null}>
        <TalkBar onClose={() => setOpen(false)} />
        <ReplyBubble />
      </Suspense>
    );
  if (hasOpener && place !== 'world') return null;
  return (
    <button type="button" className={`aj-launch aj-launch-${place}`} onClick={() => window.dispatchEvent(new Event(OPEN_CHAT))}>
      {place === 'world' && (
        <svg className="aj-launch-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 11.5a8.4 8.4 0 0 1-12.3 7.4L3 21l2.1-5.2A8.4 8.4 0 1 1 21 11.5zM8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01" />
        </svg>
      )}
      Talk to me
    </button>
  );
}
