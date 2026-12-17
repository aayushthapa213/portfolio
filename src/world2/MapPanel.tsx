/**
 * The big map: a painting of the village with a pin on every place. A pin selects; a double click or the amber button
 * travels there, the other button walks there with the robot leading. A sheet on a phone, a panel on a desktop.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { BoardContent } from './contracts.ts';
import { Icon } from './Icon.tsx';
import { mapPins, type MapPin } from './mapView.ts';
import { areaAt } from './nav.ts';
import { ui, type Runtime } from './runtime.ts';
import type { Session } from './session.ts';

const close = () => ui.setState({ map: false });
const ZOOM = { min: 1, max: 3 };
const clampZoom = (z: number) => Math.min(ZOOM.max, Math.max(ZOOM.min, z));

function Compass() {
  return (
    <svg className="w2-compass" viewBox="-50 -50 100 100" aria-hidden="true">
      <circle r="27" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M0-36L7-7 0 0-7-7zM36 0L7 7 0 0 7-7zM0 36L-7 7 0 0 7 7zM-36 0L-7-7 0 0-7 7z" fill="currentColor" />
      <path d="M0-36V0L7-7zM36 0H0L7 7zM0 36V0L-7 7zM-36 0H0L-7-7z" fill="#fff6e6" fillOpacity="0.55" />
      <text y="-39" textAnchor="middle">N</text>
      <text y="49" textAnchor="middle">S</text>
      <text x="44" y="4" textAnchor="middle">E</text>
      <text x="-44" y="4" textAnchor="middle">W</text>
    </svg>
  );
}

/** Two fingers zoom the painting; one finger is left to the browser, which pans it. */
function usePinch(box: React.RefObject<HTMLDivElement | null>, setZoom: (f: (z: number) => number) => void) {
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let last = 0;
    const gap = (t: TouchList) => Math.hypot(t[0]!.clientX - t[1]!.clientX, t[0]!.clientY - t[1]!.clientY);
    const start = (e: TouchEvent) => {
      if (e.touches.length === 2) last = gap(e.touches);
    };
    const move = (e: TouchEvent) => {
      if (e.touches.length !== 2 || !last) return;
      e.preventDefault();
      const now = gap(e.touches), k = now / last;
      last = now;
      setZoom((z) => clampZoom(z * k));
    };
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    return () => {
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
    };
  }, [box, setZoom]);
}

export default function MapPanel({ rt, session, boards }: { rt: Runtime; session: Session; boards: readonly BoardContent[] }) {
  const pins = useMemo(() => mapPins(rt.layout, boards), [rt, boards]);
  const [here] = useState(() => areaAt(rt.layout, rt.visitor.x, rt.visitor.z));
  const [selected, setSelected] = useState(() => (pins.find((p) => p.place.area === here) ?? pins[0])?.place.key);
  const [zoom, setZoom] = useState(1);
  const root = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLDivElement>(null);
  usePinch(view, setZoom);

  useEffect(() => {
    const from = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    rt.input.keys.clear();
    root.current?.querySelector<HTMLElement>('.w2-pin[aria-pressed="true"]')?.focus({ preventScroll: true });
    // On a phone the painting is wider than the sheet: open it on its middle.
    const el = view.current;
    if (el) el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target instanceof HTMLElement && e.target.closest('input,textarea,select,[contenteditable=true],.aj-talk')) return;
      if (e.key === 'Escape' || (e.code === 'KeyM' && !e.repeat)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        close();
        return;
      }
      if (e.key !== 'Tab' || !root.current) return;
      const all = [...root.current.querySelectorAll<HTMLElement>('button')].filter((b) => b.offsetParent !== null);
      const i = all.indexOf(document.activeElement as HTMLElement);
      if (i < 0 || (e.shiftKey ? i === 0 : i === all.length - 1)) {
        e.preventDefault();
        all.at(e.shiftKey ? -1 : 0)?.focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      // Whatever opened the map gets the focus back; the mini-map card is drawn again after this.
      requestAnimationFrame(() => {
        const to = from?.isConnected && from !== document.body ? from : document.querySelector<HTMLElement>('.w2-map-title');
        to?.focus({ preventScroll: true });
      });
    };
  }, [rt]);

  const chosen = pins.find((p) => p.place.key === selected);
  const travel = (pin: MapPin) => {
    close();
    void session.quickTravel(pin.place);
  };
  const guide = (pin: MapPin) => {
    close();
    void session.walkMe(pin.place);
  };

  return (
    <div className="w2-atlas">
      <div className="w2-atlas-dim" aria-hidden="true" onClick={close} />
      <div ref={root} className="w2-atlas-panel" role="dialog" aria-modal="true" aria-labelledby="w2-atlas-title" aria-describedby="w2-atlas-sub">
        <button type="button" className="btn w2-atlas-open" onClick={close}>
          <Icon name="map" />
          Map open
        </button>
        <header className="w2-atlas-head">
          <h2 id="w2-atlas-title">World map // Explore Aayush’s village</h2>
          <p id="w2-atlas-sub">Select a location to explore or let Aayush Jr. guide you.</p>
          <button type="button" className="w2-atlas-close" onClick={close}>
            Esc / Close
          </button>
        </header>
        <div className="w2-atlas-frame">
          <div ref={view} className="w2-atlas-view">
            <div className="w2-atlas-paint" style={{ '--zoom': zoom } as React.CSSProperties}>
              <img src={`${import.meta.env.BASE_URL}world2/map.webp`} alt="" draggable={false} />
              {pins.map((pin) => {
                const on = pin.place.key === selected;
                const current = pin.place.area !== null && pin.place.area === here;
                return (
                  <button
                    key={pin.place.key}
                    type="button"
                    className="w2-pin"
                    style={{ left: `${pin.x * 100}%`, top: `${pin.y * 100}%` }}
                    data-current={current || undefined}
                    data-side={pin.x > 0.62 ? 'left' : 'right'}
                    aria-pressed={on}
                    aria-label={`${pin.label}. ${pin.line}${current ? ' (Current Location)' : ''}`}
                    onClick={() => setSelected(pin.place.key)}
                    onDoubleClick={() => travel(pin)}
                  >
                    {on ? (
                      <span className="w2-pin-tip" aria-hidden="true">
                        <b>{pin.label}</b>
                        <span>{pin.line}</span>
                        {current && <span>(Current Location)</span>}
                      </span>
                    ) : (
                      <span className="w2-pin-label" aria-hidden="true">
                        {pin.label}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
          <Compass />
          <div className="w2-atlas-zoom">
            <button type="button" aria-label="Zoom in" disabled={zoom >= ZOOM.max} onClick={() => setZoom(clampZoom(zoom + 0.5))}>
              +
            </button>
            <button type="button" aria-label="Zoom out" disabled={zoom <= ZOOM.min} onClick={() => setZoom(clampZoom(zoom - 0.5))}>
              −
            </button>
          </div>
        </div>
        <div className="w2-atlas-actions">
          <button type="button" className="btn w2-guide" disabled={!chosen} onClick={() => chosen && travel(chosen)}>
            Fast travel to selected
            <Icon name="arrow" />
          </button>
          <button type="button" className="btn w2-atlas-second" disabled={!chosen} onClick={() => chosen && guide(chosen)}>
            <Icon name="guide" />
            Let Aayush Jr. guide me
          </button>
          <p>Click any location to fast travel.</p>
        </div>
      </div>
    </div>
  );
}
