/** Loads the packed dot-face (scripts/face/pack-points.mjs) and unpacks it into one interleaved Float32Array. */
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
  /** Present when the file carries depth. Lengths are in crop widths, v values in crop heights. */
  /** The longest way a lid dot goes in a blink, in crop heights. */
  travel?: number;
  turn?: { zMin: number; zMax: number; pivotZ: number; centreX: number; pivotY: number; neck: [number, number]; mouthZ: number };
}
export interface FacePoints {
  meta: FaceMeta;
  count: number;
  /** Per point: u, v (0..1 of the crop), size, alpha, r, g, b (0..1), eye part (1 iris, 2 lid, 3 lash, 0.6 behind the lips, 0.4 under-layer, 0.15 edge light), seed, z (crop widths), dz/dx, key light, rim light, way in a blink (crop heights). */
  data: Float32Array;
  stride: 14;
}

export function unpack(file: ArrayBuffer): FacePoints {
  const view = new DataView(file);
  const metaLen = view.getUint32(0, true);
  const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, metaLen))) as FaceMeta;
  const n = view.getUint32(4 + metaLen, true);
  let o = 8 + metaLen;
  const data = new Float32Array(n * 14);
  const turn = meta.turn;
  const bytes = turn ? 14 : 9;
  let seed = 12345;
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < n; i++, o += bytes) {
    const u = view.getUint16(o, true) / (meta.grid ?? 1000);
    const v = view.getUint16(o + 2, true) / (meta.grid ?? 1000);
    const eye = turn ? view.getUint8(o + 13) : 0;
    const kind = eye >> 6;
    data.set([u, v, view.getUint8(o + 4) / 100, view.getUint8(o + 5) / 100, view.getUint8(o + 6) / 255, view.getUint8(o + 7) / 255, view.getUint8(o + 8) / 255, kind || (eye === 3 ? 0.15 : eye === 2 ? 0.4 : eye ? 0.6 : 0), rnd(), turn ? turn.zMin + (view.getUint8(o + 9) / 255) * (turn.zMax - turn.zMin) : 0, turn ? (view.getUint8(o + 10) / 255) * 6 - 3 : 0, turn ? view.getUint8(o + 11) / 255 : 0.5, turn ? view.getUint8(o + 12) / 255 : 0, kind ? ((eye & 63) / 63) * (meta.travel ?? 0) : 0], i * 14);
  }
  return { meta, count: n, data, stride: 14 };
}

export async function loadPoints(phone: boolean, signal?: AbortSignal): Promise<FacePoints | null> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}face/points-${phone ? 'phone' : 'desktop'}.bin`, { signal });
    return res.ok ? unpack(await res.arrayBuffer()) : null;
  } catch {
    return null;
  }
}
