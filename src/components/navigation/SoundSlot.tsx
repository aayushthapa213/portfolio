import { SoundToggle } from '../../features/sound/index.ts';

/** The sound toggle's place in the header. Its own text size is brought to the landing's small token in CSS. */
export function SoundSlot({ className = '', word = 'Sound' }: { className?: string; word?: string }) {
  return (
    <div className={`sound-slot flex min-h-11 items-center ${className}`}>
      <SoundToggle word={word} />
    </div>
  );
}
