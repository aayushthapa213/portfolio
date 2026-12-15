import { enterWorld, startWorld } from '../../components/navigation/enterWorld.ts';
import type { useSound } from '../sound/index.ts';
import { experienceStore } from '../../stores/experienceStore.ts';
import { landingStore } from './landingStore.ts';
import { stopSpeech } from './speech.ts';

/** How long the robot's flight at the camera lasts before the world opens. */
export const DIVE_MS = 650;

/** Into the world: speech stops and the landing bed fades out as the journey takes over the audio. */
export function enter(e: React.MouseEvent, sound: ReturnType<typeof useSound>) {
  if (e.defaultPrevented) return;
  const s = experienceStore.getState();
  const fly = s.canRender3d && !s.reducedMotion && landingStore.getState().robotReady && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
  if (fly) {
    // The robot flies at the camera first; the world opens as it fills the screen.
    e.preventDefault();
    landingStore.setState({ leaving: true });
    window.setTimeout(startWorld, DIVE_MS);
  } else {
    enterWorld(e);
    if (!e.defaultPrevented) return;
  }
  stopSpeech();
  sound.setDucked(false);
  sound.cue('enter');
  setTimeout(sound.stopAll, 550);
}
