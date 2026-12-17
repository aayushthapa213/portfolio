/** Tufts standing up out of the Ping ground's grass: one instanced mesh of crossed cards, eight triangles each, wound both ways so neither side is lit as a back face. */
import { BufferAttribute, BufferGeometry, Color, InstancedMesh, MeshLambertMaterial, Object3D } from 'three';
import { blades, dice, picture } from '../scene/GateDressing.tsx';

export function makeTufts(count: number): { mesh: InstancedMesh; dispose(): void } {
  const geometry = new BufferGeometry();
  const position: number[] = [], uv: number[] = [], index: number[] = [];
  for (const [x, z] of [[0.5, 0], [0, 0.5]] as const) {
    const i = position.length / 3;
    position.push(-x, 0, -z, x, 0, z, -x, 1, -z, x, 1, z);
    uv.push(0, 0, 1, 0, 0, 1, 1, 1);
    index.push(i, i + 1, i + 2, i + 2, i + 1, i + 3, i, i + 2, i + 1, i + 2, i + 3, i + 1);
  }
  geometry.setIndex(index);
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  // Lit like the ground they grow from, whichever way a card happens to face.
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(24).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  const map = picture(blades);
  const material = new MeshLambertMaterial({ map, alphaTest: 0.4 });
  const mesh = new InstancedMesh(geometry, material, count);
  mesh.name = 'ping-tufts';
  mesh.raycast = () => {};
  const r = dice(11), o = new Object3D(), c = new Color();
  for (let i = 0; i < count; ) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r());
    const x = Math.cos(a) * d * 12.4, z = Math.sin(a) * d * 13.6;
    // None on the worn earth under the seat.
    if ((x / 1.5) ** 2 + (z / 3.8) ** 2 < 1) continue;
    const s = (0.22 + 0.26 * r()) * (1 - 0.45 * d);
    o.position.set(x, 0.09, z);
    o.rotation.y = r() * Math.PI;
    o.scale.set(s * 1.5, s, s * 1.5);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
    mesh.setColorAt(i++, c.setHSL(0.17 + 0.07 * r(), 0.45, 0.55 + 0.2 * r()));
  }
  mesh.computeBoundingSphere();
  return {
    mesh,
    dispose: () => {
      geometry.dispose();
      material.dispose();
      map.dispose();
      mesh.dispose();
    },
  };
}
