import { experienceStore, useExperience, type Notice } from '../../stores/experienceStore.ts';

const TEXT: Record<Notice, string> = {
  unavailable: 'Showing the 2D journey. 3D needs hardware WebGL2.',
  'context-lost': 'The 3D view stopped, so this is the 2D version. Open a new tab to try 3D again.',
  'load-failed': 'The 3D view could not load, so this is the 2D version. Reload the page to try again.',
};

export function WorldNotice() {
  const notice = useExperience((s) => s.notice);
  /** Only the Lite choice keeps this visitor in 2D, so it can be taken back here. */
  const choseLite = useExperience((s) => s.quality === 'lite' && s.tier > 0 && !s.fallback2d);
  const show3d = () => {
    experienceStore.getState().setQuality('high');
    experienceStore.getState().enter3d();
  };
  if (!notice) return null;
  return (
    <div className="wrap pt-20">
      <div className="notice" role="status">
        <p>{choseLite ? 'Quality is set to Lite, so this is the 2D version.' : TEXT[notice]}</p>
        {choseLite && (
          <button type="button" className="btn btn-primary" onClick={show3d}>
            Show it in 3D
          </button>
        )}
        <button type="button" className="btn" onClick={() => experienceStore.getState().dismissNotice()}>
          Dismiss
        </button>
      </div>
    </div>
  );
}
