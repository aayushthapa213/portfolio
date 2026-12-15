/** What the robot is doing right now. The brain (landing, later chat and voice) writes it; the renderer reads it. */
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import type { RobotState } from '../experience/robot/adapters.ts';

export interface RobotStoreState {
  state: RobotState;
  set(state: RobotState): void;
}

export const robotStore = createStore<RobotStoreState>((set) => ({ state: 'idle', set: (state) => set({ state }) }));
export const useRobot = <T,>(sel: (s: RobotStoreState) => T): T => useStore(robotStore, sel);
