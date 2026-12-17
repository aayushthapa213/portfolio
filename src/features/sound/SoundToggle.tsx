import { useSound } from './useSound.ts';

export function SoundToggle({ word = 'Sound' }: { word?: string }) {
  const { enabled, supported, toggle } = useSound();
  return (
    <button
      type="button"
      className="link meta inline-flex min-h-11 min-w-11 items-center justify-center gap-2 text-xs disabled:cursor-not-allowed disabled:opacity-60"
      aria-label={supported ? word : `${word} unavailable`}
      aria-pressed={supported && enabled}
      disabled={!supported}
      onClick={toggle}
    >
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="size-4" focusable="false">
        <path d={enabled && supported ? 'M2 8.5v3M6 5v10M10 2.5v15M14 6v8M18 8.5v3' : 'M2 9.5v1M6 8v4M10 7v6M14 8v4M18 9.5v1'} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
      <span aria-hidden="true">{supported ? `${word} ${enabled ? 'on' : 'off'}` : `${word} unavailable`}</span>
    </button>
  );
}
