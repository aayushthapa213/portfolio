/** Whose turn it is on the ping. No three.js and no clock of its own, so it is tested on its own. */

export type Turn =
  /** A villager is swinging. */
  | 'swinging'
  /** The rider is letting the swing die down so they can step off. */
  | 'slowing'
  /** The old rider walks to the back and the front of the line walks up. */
  | 'changing'
  /** The swing is empty and held for the visitor. */
  | 'yours'
  /** The visitor is on the ping. */
  | 'visitor';

export interface Queue {
  turn: Turn;
  /** Seconds in this turn. */
  t: number;
  /** Villager ids. The first is the one on the ping, or the next to get on. */
  line: number[];
}

export interface QueueInput {
  /** Metres from the visitor to the ping. */
  distance: number;
  riding: boolean;
  /** The swing has all but stopped. */
  still: boolean;
}

/** Coming this close asks for the ping; going this far away gives it back. The gap stops it flickering. */
export const ASK_AT = 8.5;
export const LEAVE_AT = 13;
export const TURN_SECONDS = 26;
export const CHANGE_SECONDS = 4.5;

export const createQueue = (ids: readonly number[]): Queue => ({ turn: 'swinging', t: 0, line: [...ids] });

/** The villager on the seat now, or null while nobody is. */
export const riderOf = (q: Queue): number | null => (q.turn === 'swinging' || q.turn === 'slowing' ? (q.line[0] ?? null) : null);

const to = (q: Queue, turn: Turn, line = q.line): Queue => ({ turn, t: 0, line });
const rotated = (line: number[]) => (line.length > 1 ? [...line.slice(1), line[0]!] : line);

export function advance(q: Queue, dt: number, input: QueueInput): Queue {
  if (input.riding) return q.turn === 'visitor' ? q : to(q, 'visitor');
  const asking = input.distance < ASK_AT;
  const next = { ...q, t: q.t + dt };
  switch (q.turn) {
    case 'visitor':
      // They have just stepped off beside the ping: it stays theirs until they walk away.
      return to(q, 'yours');
    case 'swinging':
      return asking || next.t >= TURN_SECONDS ? to(q, 'slowing') : next;
    case 'slowing':
      if (!input.still) return next;
      // The rider steps off to the back of the line either way.
      return to(q, asking ? 'yours' : 'changing', rotated(q.line));
    case 'changing':
      if (asking) return to(q, 'yours');
      return next.t >= CHANGE_SECONDS ? to(q, 'swinging') : next;
    case 'yours':
      return input.distance > LEAVE_AT ? to(q, 'changing') : next;
  }
}
