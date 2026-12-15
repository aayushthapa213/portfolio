import { useEffect, useRef, useState } from 'react';
import { introLines } from '../../data/companion.ts';
import { useExperience } from '../../stores/experienceStore.ts';
import { robotStore } from '../../stores/robotStore.ts';
import { useSound } from '../sound/index.ts';
import { BypassPanel } from './BypassPanel.tsx';
import { enter } from './enter.ts';
import { introSkipped, landingStore, saveIntroSkipped, useLanding } from './landingStore.ts';
import { RobotStage } from './RobotStage.tsx';
import { speakLines, speechSupported, stopSpeech } from './speech.ts';

export interface LiveRobotProps {
  /** The full-hero overlay the canvas fills. */
  host: HTMLElement;
  /** The stage frame: where the robot settles. */
  frame: HTMLElement;
  onReady: () => void;
  onFail: () => void;
}

/**
 * The landing page: Aayush Jr. greets, three caption lines say who Aayush is, and one button goes in.
 * Plain HTML in reading order. Speech starts only after a tap; captions are always the same visible text.
 */
export function Landing({ Live }: { Live: React.ComponentType<LiveRobotProps> }) {
  const sound = useSound();
  const soundRef = useRef(sound);
  soundRef.current = sound;
  const speaking = useLanding((s) => s.speaking);
  const world = useExperience((s) => s.mode === '3d');
  const [skipped, setSkipped] = useState(introSkipped);
  const [bypass, setBypass] = useState(false);
  const [canSpeak] = useState(speechSupported);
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
    const id = window.setTimeout(() => robotStore.getState().set('idle'), 2600);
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
    // Everything audible starts here, inside the tap: the unified sound switch, then the speech queue.
    soundRef.current.setMuted(false);
    soundRef.current.setDucked(true);
    robotStore.getState().set('speaking');
    speakLines(introLines, {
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

  return (
    <div className="landing">
      <div inert={bypass}>
        <section className="landing-hero wrap" aria-label="Introduction">
          <RobotStage Live={Live} />
          <div className="landing-copy">
            <p className="landing-eyebrow">Meet your guide</p>
            <h1 className="landing-title">Aayush Jr.</h1>
            {!skipped && (
              <ol className="landing-lines" aria-label="Aayush Jr. says">
                {introLines.map((line, i) => (
                  <li key={line} className={speaking === i ? 'is-now' : undefined} style={{ ['--i' as string]: i }}>
                    {line}
                  </li>
                ))}
              </ol>
            )}
            {/* A visual mirror of the line being spoken: the lines above are the accessible text. */}
            <p className="landing-captions" aria-hidden="true" data-on={speaking >= 0}>
              {speaking >= 0 ? `Captions on. ${introLines[speaking]}` : ''}
            </p>
            <div className="landing-controls" role="group" aria-label="Voice and intro controls">
              {canSpeak && (
                <button type="button" className="btn" aria-pressed={speaking >= 0} onClick={hear}>
                  {speaking >= 0 ? 'Stop' : 'Tap to hear'}
                </button>
              )}
              <button type="button" className="btn" aria-pressed={sound.muted} onClick={sound.muted ? () => sound.setMuted(false) : mute}>
                Mute
              </button>
              <button type="button" className="btn" aria-pressed={skipped} onClick={skip}>
                {skipped ? 'Show intro' : 'Skip intro'}
              </button>
            </div>
            <div className="landing-go">
              <a ref={explore} href="#chapters" data-enter-world className="btn btn-primary min-h-14 px-8" onClick={(e) => enter(e, soundRef.current)}>
                Explore Aayush’s world
              </a>
              <button ref={bypassButton} type="button" className="link landing-bypass" onClick={() => setBypass(true)}>
                Skip the intro. Show me the work
              </button>
            </div>
          </div>
        </section>
      </div>
      {bypass && <BypassPanel onClose={() => setBypass(false)} returnFocus={() => bypassButton.current} />}
    </div>
  );
}
