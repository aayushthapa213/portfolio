import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { Bubble } from '../bubble/Bubble.tsx';
import { heroKicker, heroLine, introLines } from '../../data/companion.ts';
import { useExperience } from '../../stores/experienceStore.ts';
import { robotStore } from '../../stores/robotStore.ts';
import { useSound } from '../sound/index.ts';
import { BypassPanel } from './BypassPanel.tsx';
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

const icon = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;
const SpeakerIcon = () => (
  <svg {...icon}>
    <path d="M11 5 6 9H3v6h3l5 4V5z" />
    <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />
  </svg>
);
const MuteIcon = () => (
  <svg {...icon}>
    <path d="M11 5 6 9H3v6h3l5 4V5zM16 9l6 6M22 9l-6 6" />
  </svg>
);
const ChatIcon = () => (
  <svg {...icon}>
    <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
    <path d="M8.5 12h.01M12 12h.01M15.5 12h.01" />
  </svg>
);
const SkipIcon = () => (
  <svg {...icon}>
    <path d="m5 5 9 7-9 7V5zM19 5v14" />
  </svg>
);

/**
 * The landing page: one screen on the cave mouth. Aayush's name and line, and Aayush Jr. introducing itself from a
 * speech bubble. Plain HTML; speech starts only after a tap, and the bubble's text is the caption.
 */
export function Landing({ Live }: { Live: React.ComponentType<LiveRobotProps> }) {
  const sound = useSound();
  const soundRef = useRef(sound);
  soundRef.current = sound;
  const speaking = useLanding((s) => s.speaking);
  const leaving = useLanding((s) => s.leaving);
  const world = useExperience((s) => s.mode === '3d');
  const [skipped, setSkipped] = useState(introSkipped);
  const [bypass, setBypass] = useState(false);
  const canSpeak = useSyncExternalStore(onVoicesChanged, () => resolveNarrator() !== null);
  const [zone, setZone] = useState<HTMLHeadingElement | null>(null);
  const [dock, setDock] = useState<HTMLDivElement | null>(null);
  const [hero, setHero] = useState<HTMLElement | null>(null);
  const bypassButton = useRef<HTMLButtonElement>(null);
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

  const mute = () => {
    stop();
    soundRef.current.setMuted(true);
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
      <div inert={bypass}>
        <section ref={setHero} className="landing-hero" aria-label="Introduction">
          <HeroScene />
          <div className="landing-grid">
            <div className="landing-who">
              <h1 ref={setZone} className="landing-title">
                <span>Aayush</span> <span>Thapa</span>
              </h1>
              <p className="landing-line">{heroLine}</p>
              <div className="landing-go">
                <a ref={explore} href="#chapters" data-enter-world className="btn btn-primary landing-explore" onClick={(e) => enter(e, soundRef.current)}>
                  Explore Aayush’s world
                  <span aria-hidden="true" className="landing-explore-arrow">
                    →
                  </span>
                </a>
                <button type="button" className="talk-chip" data-open-chat onClick={() => window.dispatchEvent(new CustomEvent(OPEN_CHAT))}>
                  <ChatIcon />
                  Talk to me
                </button>
              </div>
              <button ref={bypassButton} type="button" className="link landing-bypass" onClick={() => setBypass(true)}>
                Just show me the work
              </button>
            </div>
            <div className="landing-guide">
              <RobotDock ref={setDock} />
            </div>
          </div>
          <RobotFlight Live={Live} zone={zone} dock={dock} />
          {hero &&
            createPortal(
              <Bubble className="bubble aj-bubble-hero" pin={dock} avoid=".landing-who" data-quiet={skipped && speaking < 0}>
                {(!skipped || speaking >= 0) && (
                  <p className="bubble-say" aria-live="polite" aria-label="Aayush Jr. says">
                    {say}
                  </p>
                )}
                <div className="bubble-foot" role="group" aria-label="Voice and intro controls">
                  {canSpeak ? (
                    <button type="button" className="bubble-btn" aria-pressed={speaking >= 0} onClick={hear}>
                      <SpeakerIcon />
                      {speaking >= 0 ? 'Stop' : 'Tap to hear'}
                    </button>
                  ) : (
                    <p className="bubble-note">Voice coming soon on this device</p>
                  )}
                  <button type="button" className="bubble-btn" aria-pressed={sound.muted} onClick={sound.muted ? () => sound.setMuted(false) : mute}>
                    <MuteIcon />
                    <span className="bubble-btn-label">Mute</span>
                  </button>
                  <button type="button" className="bubble-btn" onClick={skip}>
                    <SkipIcon />
                    <span className="bubble-skip-label">{skipped ? 'Show intro' : 'Skip intro'}</span>
                  </button>
                </div>
              </Bubble>,
              hero,
            )}
        </section>
      </div>
      {bypass && <BypassPanel onClose={() => setBypass(false)} returnFocus={() => bypassButton.current} />}
    </div>
  );
}
