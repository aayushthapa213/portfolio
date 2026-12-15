import { useEffect, useRef, useState } from 'react';
import type { LiveRobotProps } from './Landing.tsx';
import { useExperience } from '../../stores/experienceStore.ts';
import { landingStore, useLanding } from './landingStore.ts';
import { liveRobotAllowed } from './mode.ts';

const STILL = `${import.meta.env.BASE_URL}images/aayush-jr-still.webp`;

/**
 * The stage frame. The 2D still is the robot wherever the live one is not allowed or has failed (no WebGL, reduced
 * motion, save-data). Otherwise the frame is the spot the live robot, a lazy canvas over the whole hero, flies to.
 * While it loads a visitor can give up on it.
 */
export function RobotStage({ Live }: { Live: React.ComponentType<LiveRobotProps> }) {
  const [live] = useState(liveRobotAllowed);
  const failed = useLanding((s) => s.robotFailed);
  const ready = useLanding((s) => s.robotReady);
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const [frame, setFrame] = useState<HTMLDivElement | null>(null);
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
    const id = requestAnimationFrame(() => setGo(true));
    return () => cancelAnimationFrame(id);
  }, [live]);

  const fail = () => {
    if (lost.current) return;
    lost.current = true;
    landingStore.setState({ robotFailed: true, robotReady: false });
  };

  const loading = live && go && !failed && !ready && !world;

  return (
    <div className="robot-stage">
      <div className="robot-frame" ref={setFrame}>
        <img
          className={`robot-still ${live && !failed ? 'is-hidden' : ''}`}
          src={STILL}
          alt="Aayush Jr., a small stand-in robot waving"
          width={460}
          height={540}
          fetchPriority="high"
        />
        <p className="robot-badge">Stand-in robot, not the final Aayush Jr.</p>
      </div>
      {live && go && !failed && !world && (
        <div ref={setHost} className="robot-fly" data-ready={ready} aria-hidden="true">
          {host && frame && <Live host={host} frame={frame} onReady={() => landingStore.setState({ robotReady: true })} onFail={fail} />}
        </div>
      )}
      {loading && (
        <p className="robot-loading" role="status">
          Loading the robot.{' '}
          <button type="button" className="link pointer-events-auto" onClick={fail}>
            Continue without 3D
          </button>
        </p>
      )}
    </div>
  );
}
