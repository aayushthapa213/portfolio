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
      Talk to me
    </button>
  );
}
