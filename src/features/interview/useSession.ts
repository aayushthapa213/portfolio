import { useEffect, useState, useSyncExternalStore } from 'react';
import { createSession, defaultDeps, type Session, type SessionState } from './session.ts';

const INITIAL: SessionState = { phase: 'idle', notice: null, heard: '', caption: '', revealed: 0, stage: null, topic: null, on: false, spokenLeft: null, voice: null, announce: '', focusField: 0 };
const none = () => () => {};

/** One session for as long as the landing is live (not covered by the world or a case study). */
export function useSession(live: boolean): { session: Session | null; state: SessionState } {
  const [session, setSession] = useState<Session | null>(null);
  useEffect(() => {
    if (!live) return;
    const s = createSession(defaultDeps());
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
