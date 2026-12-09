import { enterWorld } from '../../components/navigation/enterWorld.ts';
import type { useSound } from '../sound/index.ts';

/** Into the world: the landing bed fades out as the journey takes over the audio. */
export function enter(e: React.MouseEvent, sound: ReturnType<typeof useSound>) {
  if (e.defaultPrevented) return;
  enterWorld(e);
  if (!e.defaultPrevented) return;
  sound.cue('enter');
  setTimeout(sound.stopAll, 550);
}
