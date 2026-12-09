import { useEffect, useRef, useState } from 'react';
import type { LiveKiriProps } from './Landing.tsx';
import { useExperience } from '../../stores/experienceStore.ts';
import { landingStore, useLanding } from './landingStore.ts';
import { liveKiriAllowed } from './mode.ts';

const STILL = `${import.meta.env.BASE_URL}images/kiri-still.webp`;

/**
 * Kiri, centre-stage and pinned. The still is always in the layout; the live canvas fades in over it once its
 * first frame is drawn. Where live is not allowed, or fails, the still stays with a slow CSS float.
 */
export function KiriStage({ Live }: { Live: React.ComponentType<LiveKiriProps> }) {
  const [live] = useState(liveKiriAllowed);
  const failed = useLanding((s) => s.kiriFailed);
  const ready = useLanding((s) => s.kiriReady);
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const lost = useRef(false);
  // One WebGL context at a time: the canvas goes while the 3D world is open and comes back after.
  const world = useExperience((s) => s.mode === '3d');
  useEffect(() => {
    if (world) landingStore.setState({ kiriReady: false });
  }, [world]);

  // Start the download after first paint, and never hold the page for it: the intro has its own cap.
  const [go, setGo] = useState(false);
  useEffect(() => {
    if (!live) return;
    const id = requestAnimationFrame(() => setGo(true));
    return () => cancelAnimationFrame(id);
  }, [live]);

  const fail = () => {
    if (lost.current) return;
    lost.current = true;
    landingStore.setState({ kiriFailed: true, kiriReady: false });
  };

  return (
    <div className="kiri-stage" aria-hidden="true">
      <div className="kiri-box" data-kiri-box>
        <img
          className={`kiri-still ${live && ready && !failed ? 'is-hidden' : ''} ${live && !failed ? '' : 'kiri-float'}`}
          src={STILL}
          alt=""
          width={460}
          height={540}
          fetchPriority="high"
        />
        {live && go && !failed && !world && (
          <div ref={setHost} className="kiri-live" data-ready={ready}>
            {host && <Live host={host} onReady={() => landingStore.setState({ kiriReady: true })} onFail={fail} />}
          </div>
        )}
      </div>
    </div>
  );
}
