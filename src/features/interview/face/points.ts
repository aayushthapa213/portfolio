/** Loads the packed dot-face (scripts/face/pack-points.mjs) and unpacks it into one interleaved Float32Array. */
import type { Turn } from './turn.ts';

export interface FaceMeta {
  spacing: number;
  cropW: number;
  cropH: number;
  aspect: number;
  /** Full scale of x and y in the file; older files used 1000. */
  grid?: number;
  mouth: [number, number];
  nose: [number, number];
  chest: [number, number];
  eyes: [number, number][];
  /** The longest way a lid dot goes in a blink, in crop heights. */
  travel?: number;
  /** Present when the file carries depth. Lengths are in crop widths, v values in crop heights. */
  turn?: Turn;
}
export interface FacePoints {
  meta: FaceMeta;
  count: number;
  /** Per point: u, v (0..1 of the crop), size, alpha, r, g, b (0..1), eye part (1 iris, 2 lid, 3 lash, 0.6 behind the lips, 0.7 upper teeth, 0.4 under-layer, 0.15 edge light, 0.06 neck behind the jaw, 0.08 loose hair at the outline, 0.04 ear from the front, 0.02 ear from the side), seed, z (crop widths), dz/dx, key light, rim light, way in a blink (crop heights), share of the turn. */
  data: Float32Array;
  stride: 15;
}

/** The parts without eye bits: 1 behind the lips, 2 under-layer, 3 edge light, 4 ear from the side, 5 ear from the front, 6 neck behind the jaw, 7 upper teeth, 8 loose hair at the outline. */
const PARTS = [0, 0.6, 0.4, 0.15, 0.02, 0.04, 0.06, 0.7, 0.08];

export function unpack(file: ArrayBuffer): FacePoints {
  const view = new DataView(file);
  const metaLen = view.getUint32(0, true);
  const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, metaLen))) as FaceMeta;
  const n = view.getUint32(4 + metaLen, true);
  let o = 8 + metaLen;
  const data = new Float32Array(n * 15);
  const turn = meta.turn;
  const bytes = turn ? 15 : 9;
  let seed = 12345;
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < n; i++, o += bytes) {
    const u = view.getUint16(o, true) / (meta.grid ?? 1000);
    const v = view.getUint16(o + 2, true) / (meta.grid ?? 1000);
    const eye = turn ? view.getUint8(o + 13) : 0;
    const kind = eye >> 6;
    // written one by one: a list for each of the thousands of dots is slow on a phone
    const at = i * 15;
    data[at] = u;
    data[at + 1] = v;
    data[at + 2] = view.getUint8(o + 4) / 100;
    data[at + 3] = view.getUint8(o + 5) / 100;
    data[at + 4] = view.getUint8(o + 6) / 255;
    data[at + 5] = view.getUint8(o + 7) / 255;
    data[at + 6] = view.getUint8(o + 8) / 255;
    data[at + 7] = kind || (PARTS[eye] ?? 0);
    data[at + 8] = rnd();
    data[at + 9] = turn ? turn.zMin + (view.getUint8(o + 9) / 255) * (turn.zMax - turn.zMin) : 0;
    data[at + 10] = turn ? (view.getUint8(o + 10) / 255) * 6 - 3 : 0;
    data[at + 11] = turn ? view.getUint8(o + 11) / 255 : 0.5;
    data[at + 12] = turn ? view.getUint8(o + 12) / 255 : 0;
    data[at + 13] = kind ? ((eye & 63) / 63) * (meta.travel ?? 0) : 0;
    data[at + 14] = turn ? view.getUint8(o + 14) / 255 : 0;
  }
  return { meta, count: n, data, stride: 15 };
}

export async function loadPoints(phone: boolean, signal?: AbortSignal): Promise<FacePoints | null> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}face/points-${phone ? 'phone' : 'desktop'}.bin`, { signal });
    return res.ok ? unpack(await res.arrayBuffer()) : null;
  } catch {
    return null;
  }
}
