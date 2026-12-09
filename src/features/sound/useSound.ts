import { useContext } from 'react';
import { SoundContext } from './context.ts';
import type { SoundControls } from './types.ts';

export function useSound(): SoundControls {
  const sound = useContext(SoundContext);
  if (!sound) throw new Error('useSound must be used within SoundProvider');
  return sound;
}
