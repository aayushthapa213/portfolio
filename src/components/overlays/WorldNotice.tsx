import { experienceStore, useExperience, type Notice } from '../../stores/experienceStore.ts';

const TEXT: Record<Notice, string> = {
  unavailable:
    'Showing the 2D journey. 3D needs hardware WebGL2 and a quality setting other than Lite (see the footer).',
  'context-lost': 'The 3D view stopped, so this is the 2D version. Open a new tab to try 3D again.',
  'load-failed': 'The 3D view could not load, so this is the 2D version. Reload the page to try again.',
};

export function WorldNotice() {
  const notice = useExperience((s) => s.notice);
  if (!notice) return null;
  return (
    <div className="wrap pt-6">
      <div className="hud-panel flex flex-wrap items-center justify-between gap-3" role="status">
        <p>{TEXT[notice]}</p>
        <button type="button" className="btn" onClick={() => experienceStore.getState().dismissNotice()}>
          Dismiss
        </button>
      </div>
    </div>
  );
}
