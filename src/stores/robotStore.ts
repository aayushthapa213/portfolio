/** What the robot is doing right now. The brain (landing, later chat and voice) writes it; the renderer reads it. */
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import type { RobotState } from '../experience/robot/adapters.ts';

export interface RobotStoreState {
  state: RobotState;
  /** Loudness of the robot's voice right now, 0 to 1, while audio is playing; null when there is no audio to follow. */
  level: number | null;
  set(state: RobotState): void;
}

export const robotStore = createStore<RobotStoreState>((set) => ({ state: 'idle', level: null, set: (state) => set({ state }) }));
export const useRobot = <T,>(sel: (s: RobotStoreState) => T): T => useStore(robotStore, sel);
