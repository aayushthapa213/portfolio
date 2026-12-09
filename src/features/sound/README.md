# Landing sound

`SoundProvider` contains the landing sound state, and `SoundToggle` renders the optional control. `useSound()` exposes `enabled`, `supported`, `toggle()`, `cue(name)`, `stopAll()`, and `resume()` for section triggers and the 3D-world handoff. The choice is saved as `fa-sound`; sound is off by default and the Web Audio engine is dynamically loaded after opt-in. Unsupported browsers retain a disabled “Sound unavailable” control.

The palette is fully synthesized: a slow minor/suspended pad, filtered wind, and sparse water-like droplets form a quiet ambient bed. Short cues use soft filtered noise and mellow tones for the toggle, section transitions, and hover. There are no audio assets or network requests. Reduced-motion mode skips scroll-threshold cues. On iOS, the system silent switch may mute Web Audio; the sound control does not override it.
