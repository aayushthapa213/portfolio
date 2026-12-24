import { useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { landingLife } from './lifecycle.ts';
import { createSession, defaultDeps, type Session, type SessionState } from './session.ts';

const INITIAL: SessionState = { phase: 'idle', notice: null, heard: '', caption: '', revealed: 0, stage: null, topic: null, on: false, spokenLeft: null, voice: null, announce: '', focusField: 0 };
const none = () => () => {};

/**
 * One session for as long as the landing is live (not covered by the world or a case study). It is made in a layout effect,
 * so it exists before the keys are first painted: a tap in the first moment of a slow start is never lost.
 */
export function useSession(live: boolean): { session: Session | null; state: SessionState } {
  const [session, setSession] = useState<Session | null>(null);
  useLayoutEffect(() => {
    if (!live) return;
    const s = createSession(defaultDeps());
    if (landingLife.getState().back) s.reopenSkills();
    setSession(s);
    void s.init();
    return () => {
      s.destroy();
      setSession(null);
    };
  }, [live]);
  const state = useSyncExternalStore(session ? session.store.subscribe : none, () => (session ? session.store.getState() : INITIAL));
  return { session, state };
}
