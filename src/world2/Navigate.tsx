/** Getting around the village: the Go to bar and list, the mini-map, and the first-visit hint. */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { BoardContent } from './contracts.ts';
import { Icon } from './Icon.tsx';
import { areaAt } from './nav.ts';
import { areaPlaces, boardPlaces, type Place, labelShifts } from './places.ts';
import { ui, type Runtime } from './runtime.ts';
import type { Session } from './session.ts';

export function useMedia(query: string): boolean {
  const list = useMemo(() => (typeof matchMedia === 'function' ? matchMedia(query) : null), [query]);
  return useSyncExternalStore(
    (change) => {
      list?.addEventListener('change', change);
      return () => list?.removeEventListener('change', change);
    },
    () => list?.matches ?? false,
  );
}

/** A screen with room for the bar and the map to stay open. */
export const WIDE = '(min-width: 900px) and (pointer: fine)';

interface GoProps {
  rt: Runtime;
  session: Session;
  boards: readonly BoardContent[];
}

function usePlaces({ rt, session, boards }: GoProps) {
  const [walking, setWalking] = useState(false);
  return useMemo(
    () => ({
      areas: areaPlaces(rt.layout),
      projects: boardPlaces(rt.layout, boards),
      walking,
      toggleWalking: () => setWalking((w) => !w),
      go: (place: Place) => void (walking ? session.walkMe(place) : session.quickTravel(place)),
    }),
    [rt, session, boards, walking],
  );
}

function WalkToggle({ on, toggle, className }: { on: boolean; toggle: () => void; className: string }) {
  return (
    <button type="button" className={`${className} w2-walk`} aria-pressed={on} onClick={toggle}>
      Walk me there
      <Icon name="arrow" />
    </button>
  );
}

/** Desktop: every place one click away, along the bottom of the screen. */
export function GoBar(props: GoProps) {
  const { areas, projects, walking, toggleWalking, go } = usePlaces(props);
  const [open, setOpen] = useState(false);
  return (
    <>
      {open && <div aria-hidden="true" className="w2-outside" onClick={() => setOpen(false)} />}
      <nav
        className="w2-go"
        aria-label="Go to"
        data-bubble-avoid
        onKeyDown={(e) => {
          if (e.key !== 'Escape' || !open) return;
          e.stopPropagation();
          setOpen(false);
        }}
      >
        <span className="w2-go-label" aria-hidden="true">
          Go to:
        </span>
        {areas.map((place) => (
          <button key={place.key} type="button" className="w2-go-item" onClick={() => go(place)}>
            {place.label}
          </button>
        ))}
        {projects.length > 0 && (
          <span className="w2-go-more">
            {open && (
              <ul className="hud-list w2-go-list" id="w2-projects" aria-label="Project boards">
                {projects.map((place) => (
                  <li key={place.key}>
                    <button
                      type="button"
                      className="hud-list-item"
                      onClick={() => {
                        setOpen(false);
                        go(place);
                      }}
                    >
                      {place.label}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button type="button" className="w2-go-item" aria-expanded={open} aria-controls="w2-projects" onClick={() => setOpen(!open)}>
              Projects
            </button>
          </span>
        )}
        <WalkToggle on={walking} toggle={toggleWalking} className="w2-go-item" />
      </nav>
    </>
  );
}

/** Phone: the same places as a list, opened from the Go to button. */
export function GoList({ onPick, ...props }: GoProps & { onPick: () => void }) {
  const { areas, projects, walking, toggleWalking, go } = usePlaces(props);
  const row = (place: Place) => (
    <li key={place.key}>
      <button
        type="button"
        className="hud-list-item"
        onClick={() => {
          onPick();
          go(place);
        }}
      >
        {place.label}
      </button>
    </li>
  );
  return (
    <ul className="hud-list w2-list" id="w2-list" aria-label="Go to">
      {areas.map(row)}
      {projects.length > 0 && (
        <li className="w2-list-head" aria-hidden="true">
          Projects
        </li>
      )}
      {projects.map(row)}
      <li>
        <WalkToggle on={walking} toggle={toggleWalking} className="hud-list-item" />
      </li>
    </ul>
  );
}

/** Top-down map drawn from the layout: areas, paths, the visitor, and a dot per area that travels there. */
export function MiniMap({ rt, session }: { rt: Runtime; session: Session }) {
  const arrow = useRef<SVGGElement>(null);
  const field = useRef<HTMLDivElement>(null);
  const places = useMemo(() => areaPlaces(rt.layout), [rt]);
  const [w, d] = rt.layout.size;
  useEffect(() => {
    let frame = 0;
    const draw = () => {
      const v = rt.visitor;
      arrow.current?.setAttribute('transform', `translate(${v.x} ${v.z}) rotate(${(-v.yaw * 180) / Math.PI})`);
      const box = field.current;
      if (box) {
        const here = areaAt(rt.layout, v.x, v.z);
        const fw = box.clientWidth, fh = box.clientHeight, k = fw / w;
        const you = { x: (v.x + w / 2) * k, y: (v.z + d / 2) * k, r: 6.5 * k };
        const dots = [...box.querySelectorAll<HTMLElement>('.w2-map-dot')];
        // Before anything is measured: "(current)" makes its label wider.
        for (const dot of dots) dot.toggleAttribute('data-current', dot.dataset.area === here);
        const labels = dots.map((dot) => {
          const label = dot.firstElementChild as HTMLElement;
          const applied = Number(label.dataset.shift ?? 0);
          // The dot is centred on its point by a transform, so its box starts half a width before offsetLeft.
          const left = dot.offsetLeft - dot.offsetWidth / 2 + label.offsetLeft - (dot.dataset.edge ? 0 : label.offsetWidth / 2);
          const top = dot.offsetTop - dot.offsetHeight / 2 + label.offsetTop - applied;
          return { left, top, width: label.offsetWidth, height: label.offsetHeight, dot: dot.offsetTop, current: dot.dataset.area === here };
        });
        labelShifts(labels, you, fh).forEach((shift, i) => {
          const label = dots[i]!.firstElementChild as HTMLElement;
          if (shift === Number(label.dataset.shift ?? 0)) return;
          label.dataset.shift = String(shift);
          label.style.marginTop = shift ? `${shift}px` : '';
        });
      }
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [rt, w, d]);
  return (
    <section
      className="w2-map"
      aria-label="Village overview"
      data-bubble-avoid
      // The whole card opens the big map; its dots still travel, and the title is the same thing for the keyboard.
      onClick={(e) => {
        if (!(e.target as HTMLElement).closest('.w2-map-dot')) ui.setState({ map: true });
      }}
    >
      <button type="button" className="w2-map-title" aria-haspopup="dialog">
        Map // Village overview
      </button>
      <div ref={field} className="w2-map-field" style={{ aspectRatio: `${w} / ${d}` }}>
        <svg viewBox={`${-w / 2} ${-d / 2} ${w} ${d}`} aria-hidden="true">
          {rt.layout.areas.map((area) => (
            <polygon key={area.id} className="w2-map-area" points={area.polygon.map((p) => p.join(',')).join(' ')} />
          ))}
          {rt.layout.paths.map((path) => (
            <polyline key={path.id} className="w2-map-path" points={path.points.map((p) => `${p[0]},${p[2]}`).join(' ')} />
          ))}
        </svg>
        {/* The visitor, over the dots and their labels. */}
        <svg className="w2-map-over" viewBox={`${-w / 2} ${-d / 2} ${w} ${d}`} aria-hidden="true">
          <g ref={arrow}>
            <path className="w2-map-you" d="M0 -6.5 L4.8 5 L0 2.4 L-4.8 5 Z" />
          </g>
        </svg>
        {rt.layout.areas.map((area) => {
          const place = places.find((p) => p.area === area.id);
          if (!place) return null;
          const n = area.polygon.length;
          const x = (area.polygon.reduce((s, p) => s + p[0], 0) / n + w / 2) / w;
          const z = (area.polygon.reduce((s, p) => s + p[1], 0) / n + d / 2) / d;
          return (
            <button
              key={area.id}
              type="button"
              className="w2-map-dot"
              data-area={area.id}
              style={{ left: `${x * 100}%`, top: `${z * 100}%` }}
              data-edge={x > 0.8 ? 'right' : x < 0.2 ? 'left' : undefined}
              aria-label={`Go to ${place.label}`}
              onClick={() => {
                void session.quickTravel(place);
              }}
            >
              <span aria-hidden="true">{place.label}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

const HINT_KEY = 'fa:world2:hint';

function hintSeen(): boolean {
  try {
    return localStorage.getItem(HINT_KEY) === 'done';
  } catch {
    return false;
  }
}

/** How to move, once. */
export function ControlsHint({ touch }: { touch: boolean }) {
  const [shown, setShown] = useState(() => !hintSeen());
  if (!shown) return null;
  return (
    <aside className="w2-hint" aria-label="How to move" data-w2-hint data-bubble-avoid>
      <p>{touch ? 'Drag to look, joystick to walk, push it all the way to run, tap the ground to go there.' : 'Drag to look, WASD to walk, Shift to run, click the ground to go there, M for map.'}</p>
      <button
        type="button"
        className="btn w2-guide"
        onClick={() => {
          setShown(false);
          try {
            localStorage.setItem(HINT_KEY, 'done');
          } catch {
            /* dismissed for this visit only */
          }
        }}
      >
        Got it
      </button>
    </aside>
  );
}
