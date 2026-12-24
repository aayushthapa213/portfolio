import { useId } from 'react';
import { useSound } from '../../features/sound/index.ts';
import { experienceStore, useExperience, type Quality } from '../../stores/experienceStore.ts';

export const QUALITIES: ReadonlyArray<{ id: Quality; label: string }> = [
  { id: 'high', label: 'High' },
  { id: 'balanced', label: 'Balanced' },
  { id: 'lite', label: 'Lite / 2D' },
];

/** The first world's mute, in its journey menu. */
export function MuteToggle({ className = '' }: { className?: string }) {
  const { muted, setMuted } = useSound();
  return (
    <label className={`flex min-h-11 items-center gap-2 ${className}`}>
      <input
        type="checkbox"
        className="size-4"
        checked={muted}
        onChange={(e) => setMuted(e.target.checked)}
      />
      Mute sound
    </label>
  );
}

/** Quality drives the 3D scene. Shown in the first world's menu; the village has its own list (world2/Hud.tsx). */
export function Settings({ mute = false }: { mute?: boolean }) {
  const quality = useExperience((s) => s.quality);
  const name = useId();
  return (
    <div className="flex flex-col gap-2">
      <fieldset className="flex flex-wrap items-center gap-x-5">
        <legend className="text-small text-stone">Quality</legend>
        {QUALITIES.map((q) => (
          <label key={q.id} className="flex min-h-11 items-center gap-2">
            <input
              type="radio"
              name={name}
              className="size-4"
              checked={quality === q.id}
              onChange={() => experienceStore.getState().setQuality(q.id)}
            />
            {q.label}
          </label>
        ))}
      </fieldset>
      {mute && <MuteToggle />}
      <p className="max-w-sm text-small text-stone">Quality applies to the 3D journey; Lite keeps the site in 2D.</p>
    </div>
  );
}
