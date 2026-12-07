import { useLayoutEffect, useMemo } from 'react';
import { BackSide, Color, Float32BufferAttribute, SphereGeometry } from 'three';

/** Gradient sky: warm at the horizon, cool overhead. */
export function Sky() {
  const geometry = useMemo(() => {
    const g = new SphereGeometry(180, 24, 16);
    const horizon = new Color('#f3d3a4');
    const zenith = new Color('#4d6f9e');
    const c = new Color();
    const position = g.getAttribute('position');
    const colors: number[] = [];
    for (let i = 0; i < position.count; i++) {
      c.lerpColors(horizon, zenith, Math.min(1, Math.max(0, position.getY(i) / 75)));
      colors.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new Float32BufferAttribute(colors, 3));
    return g;
  }, []);
  // Built by hand, so disposed by hand.
  useLayoutEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry}>
      <meshBasicMaterial vertexColors side={BackSide} fog={false} depthWrite={false} />
    </mesh>
  );
}
