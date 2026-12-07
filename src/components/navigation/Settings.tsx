import { experienceStore, useExperience, type Quality } from '../../stores/experienceStore.ts';

const QUALITIES: ReadonlyArray<{ id: Quality; label: string }> = [
  { id: 'high', label: 'High' },
  { id: 'balanced', label: 'Balanced' },
  { id: 'lite', label: 'Lite / 2D' },
];

/** Saved for the 3D scene. Nothing visual or audible changes yet, and the text says so. */
export function Settings() {
  const quality = useExperience((s) => s.quality);
  const muted = useExperience((s) => s.muted);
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
      <label className="flex min-h-11 items-center gap-2">
        <input
          type="checkbox"
          className="size-4 accent-cobalt"
          checked={muted}
          onChange={(e) => experienceStore.getState().setMuted(e.target.checked)}
        />
        Mute sound
      </label>
      <p className="text-sm text-mist">The 3D scene and sound are not built yet. These choices are saved for later.</p>
    </div>
  );
}
