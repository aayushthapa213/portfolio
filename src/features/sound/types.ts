export type CueName = 'enable' | 'hero' | 'projects' | 'skills' | 'education' | 'contact' | 'enter' | 'hover';

export type SoundControls = {
  /** The one mute for everything audible (ambient bed, cues and, later, speech). The opposite of `enabled`. */
  muted: boolean;
  setMuted(muted: boolean): void;
  /** Lowers the ambient mix while the robot speaks or the mic is open. */
  setDucked(ducked: boolean): void;
  pause(): void;
  enabled: boolean;
  supported: boolean;
  toggle(): void;
  cue(name: CueName): void;
  stopAll(): void;
  resume(): void;
};
