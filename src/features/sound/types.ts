export type CueName = 'enable' | 'hero' | 'projects' | 'skills' | 'education' | 'contact' | 'enter' | 'hover';

export type SoundControls = {
  enabled: boolean;
  supported: boolean;
  toggle(): void;
  cue(name: CueName): void;
  stopAll(): void;
  resume(): void;
};
