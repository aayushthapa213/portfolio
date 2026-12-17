/** Tufts standing up out of the Ping ground's grass: the village lawn's own blade clumps, as one instanced mesh. */
import { Color, DoubleSide, InstancedMesh, MeshLambertMaterial, Object3D } from 'three';
import { clump, dice } from '../scene/GateDressing.tsx';

export function makeTufts(rich: boolean): { mesh: InstancedMesh; dispose(): void } {
  const count = rich ? 700 : 240;
  const geometry = rich ? clump(4, true) : clump(3, false);
  const material = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
  const mesh = new InstancedMesh(geometry, material, count);
  mesh.name = 'ping-tufts';
  mesh.raycast = () => {};
  const r = dice(11), o = new Object3D(), c = new Color();
  for (let i = 0; i < count; ) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r());
    const x = Math.cos(a) * d * 12.4, z = Math.sin(a) * d * 13.6;
    // None on the worn earth under the seat.
    if ((x / 1.5) ** 2 + (z / 3.8) ** 2 < 1) continue;
    const s = (0.24 + 0.24 * r()) * (1 - 0.4 * d);
    o.position.set(x, 0.09, z);
    o.rotation.y = r() * Math.PI;
    o.scale.set(s * 1.15, s, s * 1.15);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
    mesh.setColorAt(i++, c.setHSL(0.15 + 0.06 * r(), 0.3, 0.72 + 0.2 * r()));
  }
  mesh.computeBoundingSphere();
  return {
    mesh,
    dispose: () => {
      geometry.dispose();
      material.dispose();
      mesh.dispose();
    },
  };
}
