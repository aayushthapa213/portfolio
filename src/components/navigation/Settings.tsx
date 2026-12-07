import { experienceStore, useExperience, type Quality } from '../../stores/experienceStore.ts';

const QUALITIES: ReadonlyArray<{ id: Quality; label: string }> = [
  { id: 'high', label: 'High' },
  { id: 'balanced', label: 'Balanced' },
  { id: 'lite', label: 'Lite / 2D' },
];

/** The one sound control, shared by the footer settings and the journey controls. */
export function MuteToggle({ className = '' }: { className?: string }) {
  const muted = useExperience((s) => s.muted);
  return (
    <label className={`flex min-h-11 items-center gap-2 ${className}`}>
      <input
        type="checkbox"
        className="size-4 accent-cobalt"
        checked={muted}
        onChange={(e) => experienceStore.getState().setMuted(e.target.checked)}
      />
      Mute sound
    </label>
  );
}

/** Quality drives the 3D scene. There is no sound yet, and the text says so. */
export function Settings() {
  const quality = useExperience((s) => s.quality);
  return (
    <div className="flex flex-col gap-2">
      <fieldset className="flex flex-wrap items-center gap-x-5">
        <legend className="eyebrow">Quality</legend>
        {QUALITIES.map((q) => (
          <label key={q.id} className="flex min-h-11 items-center gap-2">
            <input
              type="radio"
              name="quality"
              className="size-4 accent-cobalt"
              checked={quality === q.id}
              onChange={() => experienceStore.getState().setQuality(q.id)}
            />
            {q.label}
          </label>
        ))}
      </fieldset>
      <MuteToggle />
      <p className="text-sm text-mist">Quality applies to the 3D journey; Lite keeps the site in 2D. Sound is not built yet.</p>
    </div>
  );
}
