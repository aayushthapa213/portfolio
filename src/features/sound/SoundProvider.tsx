import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { SoundContext } from './context.ts';
import type { CueName } from './types.ts';
import type { SoundEngine } from './engine.ts';

const STORAGE_KEY = 'fa-sound';

type AudioWindow = Window & { webkitAudioContext?: typeof AudioContext };
const AUDIO_SUPPORTED =
  typeof window !== 'undefined' &&
  (typeof window.AudioContext === 'function' || typeof (window as AudioWindow).webkitAudioContext === 'function');

function readEnabled(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(STORAGE_KEY) === 'on';
  } catch {
    return false;
  }
}

function saveEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, enabled ? 'on' : 'off');
  } catch {
    // Audio remains usable when storage is unavailable.
  }
}

function isThresholdCue(name: CueName): boolean {
  return name === 'hero' || name === 'projects' || name === 'skills' || name === 'education' || name === 'contact';
}

/** `inWorld`: the first world is on screen. Only there does the ambience play. */
export function SoundProvider({ children, inWorld = true }: { children: ReactNode; inWorld?: boolean }) {
  const [enabled, setEnabled] = useState(readEnabled);
  const [engineReady, setEngineReady] = useState(false);
  const enabledRef = useRef(enabled);
  const enableCuePendingRef = useRef(false);
  const engineRef = useRef<SoundEngine | null>(null);
  const loadingRef = useRef<Promise<SoundEngine> | null>(null);
  const duckedRef = useRef(false);

  const getEngine = useCallback((): Promise<SoundEngine> => {
    if (engineRef.current) return Promise.resolve(engineRef.current);
    if (loadingRef.current) return loadingRef.current;

    const loading = import('./engine.ts')
      .then(({ createSoundEngine }) => {
        const engine = createSoundEngine();
        engineRef.current = engine;
        if (duckedRef.current) engine.setDucked(true);
        loadingRef.current = null;
        return engine;
      })
      .catch((error: unknown) => {
        loadingRef.current = null;
        throw error;
      });
    loadingRef.current = loading;
    return loading;
  }, []);

  const start = useCallback(
    async (): Promise<boolean> => {
      if (!AUDIO_SUPPORTED || !enabledRef.current) return false;
      const engine = await getEngine();
      if (!enabledRef.current) return false;
      const running = await engine.resume();
      if (running) setEngineReady(true);
      if (running && enableCuePendingRef.current && enabledRef.current) {
        enableCuePendingRef.current = false;
        engine.cue('enable');
      }
      return running;
    },
    [getEngine],
  );

  const toggle = useCallback(() => {
    const next = !enabledRef.current;
    enabledRef.current = next;
    enableCuePendingRef.current = next;
    setEnabled(next);
    saveEnabled(next);

    if (next) {
      void start().catch((error: unknown) => {
        console.error('Unable to start sound', error);
        enabledRef.current = false;
        enableCuePendingRef.current = false;
        setEnabled(false);
        saveEnabled(false);
      });
    } else if (engineRef.current) {
      engineRef.current.stopAll();
    }
  }, [start]);

  const setMuted = useCallback(
    (muted: boolean) => {
      if (muted === !enabledRef.current) return;
      toggle();
    },
    [toggle],
  );

  const setDucked = useCallback((ducked: boolean) => {
    duckedRef.current = ducked;
    engineRef.current?.setDucked(ducked);
  }, []);

  const pause = useCallback(() => {
    engineRef.current?.pause();
  }, []);

  const cue = useCallback((name: CueName) => {
    if (!enabledRef.current || !engineRef.current) return;
    if (isThresholdCue(name) && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    engineRef.current.cue(name);
  }, []);

  const stopAll = useCallback(() => {
    engineRef.current?.stopAll();
  }, []);

  const resume = useCallback(() => {
    if (!enabledRef.current || !engineRef.current) return;
    void engineRef.current.resume().catch((error: unknown) => {
      console.error('Unable to resume sound', error);
    });
  }, []);

  useEffect(() => {
    if (!inWorld || !enabled || !AUDIO_SUPPORTED || engineReady) return;

    const events = ['pointerdown', 'touchend', 'click', 'keydown'] as const;
    let active = false;
    const removeListeners = () => {
      if (!active) return;
      events.forEach((event) => window.removeEventListener(event, onUnlock, true));
      active = false;
    };
    const registerListeners = () => {
      if (active || !enabledRef.current) return;
      active = true;
      events.forEach((event) => window.addEventListener(event, onUnlock, { once: true, capture: true }));
    };
    const onUnlock = () => {
      removeListeners();
      void start()
        .then((running) => {
          if (!running) registerListeners();
        })
        .catch((error: unknown) => {
          console.error('Unable to unlock sound', error);
          registerListeners();
        });
    };
    registerListeners();
    return removeListeners;
  }, [inWorld, enabled, engineReady, start]);

  // Outside its world the ambience rests, whatever was saved: no other page has a switch for it.
  useEffect(() => {
    if (inWorld) resume();
    else pause();
  }, [inWorld, pause, resume]);

  return (
    <SoundContext.Provider value={{ enabled, muted: !enabled, setMuted, setDucked, pause, supported: AUDIO_SUPPORTED, toggle, cue, stopAll, resume }}>
      {children}
    </SoundContext.Provider>
  );
}
