/** Where the sound toggle sits in the header. Empty until the sound feature is wired in. */
export function SoundSlot({ className = '' }: { className?: string }) {
  return <div className={`flex min-h-11 items-center ${className}`} data-sound-slot />;
}
