import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { heroKicker, heroLine, introLines } from '../../data/companion.ts';
import { useExperience } from '../../stores/experienceStore.ts';
import { robotStore } from '../../stores/robotStore.ts';
import { useSound } from '../sound/index.ts';
import { HeroScene } from './HeroScene.tsx';
import { enter } from './enter.ts';
import { introSkipped, landingStore, saveIntroSkipped, useLanding } from './landingStore.ts';
import { RobotDock, RobotFlight } from './RobotStage.tsx';
import { onVoicesChanged, resolveNarrator, stopSpeech } from './speech.ts';

export interface LiveRobotProps {
  /** The full-hero overlay the canvas fills. */
  host: HTMLElement;
  /** What the robot loops around once on its way in: the name. */
  zone: HTMLElement;
  /** Where the robot settles, beside its speech bubble. */
  dock: HTMLElement;
  onReady: () => void;
  onFail: () => void;
}

/** Track B's chat panel listens for this; the landing only asks for it. */
export const OPEN_CHAT = 'aj:open-chat';

const WaveIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <path d="M3 10v4M7.5 6v12M12 3v18M16.5 7v10M21 10v4" />
  </svg>
);

/**
 * The landing page: one screen, looking out of a cave mouth at the village. Aayush's name and line, and Aayush Jr. introducing
 * itself from a speech card. Plain HTML; speech starts only after a tap, and the card's text is the caption.
 */
export function Landing({ Live }: { Live: React.ComponentType<LiveRobotProps> }) {
  const sound = useSound();
  const soundRef = useRef(sound);
  soundRef.current = sound;
  const speaking = useLanding((s) => s.speaking);
  const leaving = useLanding((s) => s.leaving);
  const world = useExperience((s) => s.mode === '3d');
  const [skipped, setSkipped] = useState(introSkipped);
  const canSpeak = useSyncExternalStore(onVoicesChanged, () => resolveNarrator() !== null);
  const [zone, setZone] = useState<HTMLHeadingElement | null>(null);
  const [dock, setDock] = useState<HTMLDivElement | null>(null);
  const explore = useRef<HTMLAnchorElement>(null);

  const stop = () => {
    stopSpeech();
    landingStore.setState({ speaking: -1 });
    robotStore.getState().set('idle');
    soundRef.current.setDucked(false);
  };

  // The robot arrives with a wave, then rests.
  useEffect(() => {
    robotStore.getState().set('greeting');
    // Only the wave is ended here: a visitor who has already tapped keeps the talk loop.
    const id = window.setTimeout(() => robotStore.getState().state === 'greeting' && robotStore.getState().set('idle'), 2600);
    return () => {
      window.clearTimeout(id);
      stopSpeech();
      landingStore.setState({ speaking: -1 });
      robotStore.getState().set('idle');
      soundRef.current.setDucked(false);
    };
  }, []);

  // Going into the world takes the audio with it, and the next visit starts from the hero again.
  useEffect(() => {
    if (world) stop();
    else landingStore.setState({ leaving: false });
  }, [world]);

  const hear = () => {
    if (speaking >= 0) return stop();
    const narrator = resolveNarrator();
    if (!narrator) return;
    // Everything audible starts here, inside the tap: the unified sound switch, then the speech queue.
    soundRef.current.setMuted(false);
    soundRef.current.setDucked(true);
    robotStore.getState().set('speaking');
    narrator.speak(introLines, {
      onLine: (i) => landingStore.setState({ speaking: i }),
      onEnd: stop,
    });
  };

  const skip = () => {
    stop();
    const next = !skipped;
    setSkipped(next);
    saveIntroSkipped(next);
    if (next) explore.current?.focus({ preventScroll: true });
  };

  const say = speaking >= 0 ? introLines[speaking] : heroKicker;

  return (
    <div className="landing" data-leaving={leaving}>
      <section className="landing-hero" aria-label="Introduction">
        <HeroScene />
        <div className="landing-grid">
          <div className="landing-who">
            <h1 ref={setZone} className="landing-title">
              <span>Aayush</span> <span>Thapa</span>
            </h1>
            <p className="landing-line">
              <span>{heroLine[0]}</span> <span>{heroLine[1]}</span>
            </p>
          </div>
          <div className="landing-guide">
            <div className="landing-card aj-bubble-hero" data-quiet={skipped && speaking < 0}>
              <p className="landing-card-label">Aayush Jr. // Companion</p>
              {(!skipped || speaking >= 0) && (
                <p className="landing-card-say" aria-live="polite" aria-label="Aayush Jr. says">
                  {say}
                </p>
              )}
              <div role="group" aria-label="Voice and intro controls" className="landing-card-foot">
                {canSpeak ? (
                  <button type="button" className="landing-audio" aria-pressed={speaking >= 0} onClick={hear}>
                    <WaveIcon />
                    {speaking >= 0 ? 'Stop audio' : 'Tap to play audio'}
                  </button>
                ) : (
                  <p className="landing-card-note">Voice coming soon on this device</p>
                )}
                <div className="landing-card-links">
                  <button type="button" className="landing-card-link" aria-label={skipped ? 'Show intro' : 'Skip intro'} onClick={skip}>
                    [ {skipped ? 'Show intro' : 'Skip intro'} ]
                  </button>
                  <button type="button" className="landing-card-link" aria-label="Talk to me" data-open-chat onClick={() => window.dispatchEvent(new CustomEvent(OPEN_CHAT))}>
                    [ Talk to me ]
                  </button>
                </div>
              </div>
            </div>
            <RobotDock ref={setDock} />
          </div>
          <div className="landing-go">
            <div className="landing-buttons">
              <a ref={explore} href="#chapters" data-enter-world className="landing-btn landing-explore" onClick={(e) => enter(e, soundRef.current)}>
                Enter 3D world
                <span aria-hidden="true" className="landing-explore-arrow">
                  →
                </span>
              </a>
              <a href="#projects" className="landing-btn landing-work">
                Explore work
              </a>
            </div>
            <a href="#projects" className="landing-skip">
              Skip directly to projects
            </a>
          </div>
        </div>
        <RobotFlight Live={Live} zone={zone} dock={dock} />
      </section>
    </div>
  );
}
