/** The golden-hour sky over the outdoor world, in the landing's warm light. A vertex-coloured dome: no texture to download. */
import { useLayoutEffect, useMemo } from 'react';
import { BackSide, Color, Float32BufferAttribute, SphereGeometry } from 'three';

const HORIZON = '#f7c98f';
const MIDDLE = '#f0d9bd';
const ZENITH = '#9db8cf';
/** Fog and clear colour: distant ground melts into the foot of the sky. */
const HAZE = '#e9c7a0';

/** Small enough that its far side stays inside the roam camera's far plane from anywhere the visitor can stand. */
const RADIUS = 145;

export function GoldenSky({ near = 30, far = 260 }: { near?: number; far?: number }) {
  const geometry = useMemo(() => {
    const g = new SphereGeometry(RADIUS, 24, 24);
    const [horizon, middle, zenith] = [new Color(HORIZON), new Color(MIDDLE), new Color(ZENITH)];
    const c = new Color();
    const position = g.getAttribute('position');
    const colors: number[] = [];
    for (let i = 0; i < position.count; i++) {
      const t = Math.min(1, Math.max(0, position.getY(i) / (RADIUS * 0.6)));
      if (t < 0.35) c.lerpColors(horizon, middle, t / 0.35);
      else c.lerpColors(middle, zenith, (t - 0.35) / 0.65);
      colors.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new Float32BufferAttribute(colors, 3));
    return g;
  }, []);
  useLayoutEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <>
      <color attach="background" args={[HAZE]} />
      <fog attach="fog" args={[HAZE, near, far]} />
      <mesh geometry={geometry} raycast={() => null}>
        <meshBasicMaterial vertexColors side={BackSide} fog={false} depthWrite={false} toneMapped={false} />
      </mesh>
    </>
  );
}
