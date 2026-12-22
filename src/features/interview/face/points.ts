/** Loads the packed dot-face (scripts/face/pack-points.mjs) and unpacks it into one interleaved Float32Array. */
export interface FaceMeta {
  spacing: number;
  cropW: number;
  cropH: number;
  aspect: number;
  mouth: [number, number];
  nose: [number, number];
  chest: [number, number];
  eyes: [number, number][];
}
export interface FacePoints {
  meta: FaceMeta;
  count: number;
  /** Per point: u, v (0..1 of the crop), size, alpha, r, g, b (0..1), depth, seed. */
  data: Float32Array;
  stride: 9;
}

export function unpack(file: ArrayBuffer): FacePoints {
  const view = new DataView(file);
  const metaLen = view.getUint32(0, true);
  const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, metaLen))) as FaceMeta;
  const n = view.getUint32(4 + metaLen, true);
  let o = 8 + metaLen;
  const data = new Float32Array(n * 9);
  let seed = 12345;
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < n; i++, o += 9) {
    const u = view.getUint16(o, true) / 1000;
    const v = view.getUint16(o + 2, true) / 1000;
    const dx = u - meta.nose[0] / 1000;
    const dy = (v - meta.nose[1] / 1000) / meta.aspect;
    data.set([u, v, view.getUint8(o + 4) / 100, view.getUint8(o + 5) / 100, view.getUint8(o + 6) / 255, view.getUint8(o + 7) / 255, view.getUint8(o + 8) / 255, Math.max(0, 1 - Math.hypot(dx, dy) * 2.4), rnd()], i * 9);
  }
  return { meta, count: n, data, stride: 9 };
}

export async function loadPoints(phone: boolean, signal?: AbortSignal): Promise<FacePoints | null> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}face/points-${phone ? 'phone' : 'desktop'}.bin`, { signal });
    return res.ok ? unpack(await res.arrayBuffer()) : null;
  } catch {
    return null;
  }
}
