import { useSound } from './useSound.ts';

export function SoundToggle() {
  const { enabled, supported, toggle } = useSound();
  return (
    <button
      type="button"
      className="link meta inline-flex min-h-11 min-w-11 items-center justify-center gap-2 text-xs disabled:cursor-not-allowed disabled:opacity-60"
      aria-label={supported ? 'Sound' : 'Sound unavailable'}
      aria-pressed={supported && enabled}
      disabled={!supported}
      onClick={toggle}
    >
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="size-4" focusable="false">
        <path d="M3 8v4h3l4 3V5L6 8H3Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
        {enabled && supported ? (
          <path d="M12.5 7a4 4 0 0 1 0 6m2-8a7 7 0 0 1 0 10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        ) : null}
      </svg>
      <span aria-hidden="true">{supported ? (enabled ? 'Sound on' : 'Sound off') : 'Sound unavailable'}</span>
    </button>
  );
}
