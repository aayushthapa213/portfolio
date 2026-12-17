import { useEffect, useRef, useState } from 'react';
import type { LiveRobotProps } from './Landing.tsx';
import { useExperience } from '../../stores/experienceStore.ts';
import { landingStore, useLanding } from './landingStore.ts';
import { liveRobotAllowed } from './mode.ts';

const STILL = `${import.meta.env.BASE_URL}images/aayush-jr-still.webp`;

/**
 * Where the robot rests, beside its speech bubble. The 2D still is the robot wherever the live one is not allowed or
 * has failed (no WebGL, reduced motion, save-data); otherwise the dock is empty and the live robot flies into it.
 */
export function RobotDock({ ref }: { ref: React.Ref<HTMLDivElement> }) {
  const [live] = useState(liveRobotAllowed);
  const failed = useLanding((s) => s.robotFailed);
  return (
    <div className="robot-dock" ref={ref}>
      <img
        className={`robot-still ${live && !failed ? 'is-hidden' : ''}`}
        src={STILL}
        alt="Aayush Jr., waving"
        width={460}
        height={540}
      />
    </div>
  );
}

/** The live robot: a lazy transparent canvas over the whole hero. While it loads, a visitor can give up on it. */
export function RobotFlight({ Live, zone, dock }: { Live: React.ComponentType<LiveRobotProps>; zone: HTMLElement | null; dock: HTMLElement | null }) {
  const [live] = useState(liveRobotAllowed);
  const failed = useLanding((s) => s.robotFailed);
  const ready = useLanding((s) => s.robotReady);
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const lost = useRef(false);
  // One WebGL context at a time: the canvas goes while the 3D world is open and comes back after.
  const world = useExperience((s) => s.mode === '3d');
  useEffect(() => {
    if (world) landingStore.setState({ robotReady: false });
  }, [world]);

  // Start the download after first paint; the page never waits for it.
  const [go, setGo] = useState(false);
  useEffect(() => {
    if (!live) return;
    // While the loader is up, three.js would compete with the hero for the connection and the main thread.
    let id = 0;
    const tick = () => {
      if (document.documentElement.classList.contains('boot')) id = window.setTimeout(tick, 120);
      else id = window.setTimeout(() => setGo(true), 16);
    };
    tick();
    return () => window.clearTimeout(id);
  }, [live]);

  const fail = () => {
    if (lost.current) return;
    lost.current = true;
    landingStore.setState({ robotFailed: true, robotReady: false });
  };

  if (!live || !go || failed || world) return null;
  return (
    <>
      <div ref={setHost} className="robot-fly" data-ready={ready} aria-hidden="true">
        {host && zone && dock && <Live host={host} zone={zone} dock={dock} onReady={() => landingStore.setState({ robotReady: true })} onFail={fail} />}
      </div>
      {!ready && (
        <p className="robot-loading" role="status">
          Loading Aayush Jr.{' '}
          <button type="button" className="link" onClick={fail}>
            Continue without 3D
          </button>
        </p>
      )}
    </>
  );
}
