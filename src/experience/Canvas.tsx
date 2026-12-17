/**
 * R3F's <Canvas> registers the whole of three.js as JSX elements (`extend(THREE)`), so none of it can be tree-shaken:
 * about 30 KB gzip. This is the same component for what this site uses, registering only the classes in `CATALOG`.
 * A new three.js tag in JSX must be added there; tests/unit/canvas-catalog.test.ts says so.
 */
import { createRoot, events, extend, type ReconcilerRoot, type RenderProps } from '@react-three/fiber';
import { Component, Suspense, useEffect, useInsertionEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import * as T from 'three';

export const CATALOG = {
  AmbientLight: T.AmbientLight,
  BoxGeometry: T.BoxGeometry,
  CircleGeometry: T.CircleGeometry,
  Color: T.Color,
  ConeGeometry: T.ConeGeometry,
  CylinderGeometry: T.CylinderGeometry,
  DirectionalLight: T.DirectionalLight,
  DodecahedronGeometry: T.DodecahedronGeometry,
  Fog: T.Fog,
  Group: T.Group,
  HemisphereLight: T.HemisphereLight,
  InstancedMesh: T.InstancedMesh,
  Mesh: T.Mesh,
  MeshBasicMaterial: T.MeshBasicMaterial,
  MeshStandardMaterial: T.MeshStandardMaterial,
  OctahedronGeometry: T.OctahedronGeometry,
  PlaneGeometry: T.PlaneGeometry,
  PointLight: T.PointLight,
  RingGeometry: T.RingGeometry,
  SphereGeometry: T.SphereGeometry,
  Sprite: T.Sprite,
  SpriteMaterial: T.SpriteMaterial,
  TorusGeometry: T.TorusGeometry,
};
extend(CATALOG);

type Options = Pick<RenderProps<HTMLCanvasElement>, 'camera' | 'dpr' | 'frameloop' | 'gl' | 'onCreated' | 'onPointerMissed'>;
interface Props extends Options {
  children: ReactNode;
  style?: CSSProperties;
  'aria-hidden'?: 'true';
}

class Catch extends Component<{ set: (e: Error) => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  componentDidCatch(error: Error) {
    this.props.set(error);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

const NEVER = new Promise<never>(() => {});
/** Stands in while the scene suspends, and passes the suspension on to the boundary outside the canvas. */
function Block({ set }: { set: (p: Promise<never> | null) => void }) {
  useLayoutEffect(() => {
    set(NEVER);
    return () => set(null);
  }, [set]);
  return null;
}

export function Canvas({ children, style, 'aria-hidden': ariaHidden, onPointerMissed, onCreated, ...options }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const root = useRef<ReconcilerRoot<HTMLCanvasElement> | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0, top: 0, left: 0 });
  const [block, setBlock] = useState<Promise<never> | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const missed = useRef(onPointerMissed);
  if (block) throw block;
  if (error) throw error;

  useLayoutEffect(() => {
    missed.current = onPointerMissed;
    const el = box.current!;
    const measure = () => {
      const { width, height, top, left } = el.getBoundingClientRect();
      // The layout size: a CSS transform on an ancestor must not change the drawing buffer.
      const next = { width: el.offsetWidth || width, height: el.offsetHeight || height, top, left };
      setSize((was) => (was.width === next.width && was.height === next.height && was.top === next.top && was.left === next.left ? was : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [onPointerMissed]);

  // An insertion effect outlives StrictMode's effect replay: only real removal releases the WebGL context.
  useInsertionEffect(
    () => () => {
      root.current?.unmount();
      root.current = null;
    },
    [],
  );

  useLayoutEffect(() => {
    if (!size.width || !size.height || !canvas.current) return;
    const current = (root.current ??= createRoot(canvas.current));
    void Promise.resolve(
      current.configure({
        ...options,
        events,
        size,
        onPointerMissed: (e) => missed.current?.(e),
        onCreated: (state) => {
          state.events.connect?.(box.current!);
          onCreated?.(state);
        },
      }),
    ).then(() => {
      if (root.current !== current) return;
      current.render(
        <Catch set={setError}>
          <Suspense fallback={<Block set={setBlock} />}>{children}</Suspense>
        </Catch>,
      );
    }, setError);
  });

  useEffect(() => {
    const el = canvas.current;
    return () => {
      // Before React 19.2 a subtree hidden by Suspense skips insertion cleanups; a detached canvas was removed.
      if (el && !el.isConnected) root.current?.unmount();
    };
  }, []);

  return (
    <div ref={box} aria-hidden={ariaHidden} style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden', pointerEvents: 'auto', ...style }}>
      <canvas ref={canvas} style={{ display: 'block' }} />
    </div>
  );
}
