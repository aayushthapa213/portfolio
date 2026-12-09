import { createContext } from 'react';
import type { SoundControls } from './types.ts';

export const SoundContext = createContext<SoundControls | null>(null);
