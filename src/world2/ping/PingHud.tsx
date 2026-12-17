/** The ping's buttons and keys: Ride when the visitor is close, and Pump, the view and Get off while they are on it. */
import './ping.css';
import { useEffect, useRef, useState } from 'react';
import { audio } from '../audio/index.ts';
import { ui, useUi, type Runtime } from '../runtime.ts';
import { getOff, getOn, ping, usePing } from './store.ts';

const typing = (target: EventTarget | null) => target instanceof HTMLElement && target.closest('input,textarea,select,[contenteditable=true],.aj-talk') !== null;
const PUMP_KEYS = ['Space', 'KeyW', 'ArrowUp'];

function useKeys(rt: Runtime) {
  useEffect(() => {
    const down = new Set<string>();
    const onDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
      const { near } = ping.getState();
      const { riding } = ui.getState();
      let mine = false;
      if (riding) {
        if (PUMP_KEYS.includes(e.code)) {
          down.add(e.code);
          ping.setState({ pump: true });
          mine = true;
        } else if (e.key === 'Escape') {
          getOff();
          mine = true;
        }
      } else if (near) {
        const onControl = e.target instanceof HTMLElement && e.target.closest('a,button,[role=dialog]') !== null;
        if (e.code === 'KeyE' || (e.key === 'Enter' && !onControl)) {
          if (!e.repeat) getOn();
          audio.unlock();
          mine = true;
        }
      }
      if (!mine) return;
      // The same keys walk, turn the view and leave the village otherwise.
      e.preventDefault();
      e.stopImmediatePropagation();
      rt.input.keys.clear();
    };
    const onUp = (e: KeyboardEvent) => {
      if (down.delete(e.code) && !down.size) ping.setState({ pump: false });
    };
    const onBlur = () => {
      down.clear();
      ping.setState({ pump: false });
    };
    window.addEventListener('keydown', onDown, true);
    window.addEventListener('keyup', onUp, true);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onDown, true);
      window.removeEventListener('keyup', onUp, true);
      window.removeEventListener('blur', onBlur);
    };
  }, [rt]);
}

function PumpButton() {
  const pump = usePing((s) => s.pump);
  const pushes = usePing((s) => s.pushes);
  const [good, setGood] = useState(false);
  const last = useRef(pushes);
  useEffect(() => {
    if (pushes === last.current) return;
    last.current = pushes;
    setGood(true);
    const timer = window.setTimeout(() => setGood(false), 450);
    return () => window.clearTimeout(timer);
  }, [pushes]);
  const up = () => ping.setState({ pump: false });
  return (
    <button
      type="button"
      className="w2-ping-pump"
      data-down={pump}
      data-good={good}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        ping.setState({ pump: true });
      }}
      onPointerUp={up}
      onPointerCancel={up}
      onLostPointerCapture={up}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') ping.setState({ pump: true });
      }}
      onKeyUp={up}
    >
      Pump
    </button>
  );
}

export function PingHud({ rt }: { rt: Runtime }) {
  useKeys(rt);
  const near = usePing((s) => s.near);
  const riding = useUi((s) => s.riding);
  const view = usePing((s) => s.view);
  const height = usePing((s) => s.height);
  const busy = useUi((s) => s.chapter !== null || s.fade || s.card !== null);
  if (riding)
    return (
      <div className="w2-ping" data-ping-riding role="group" aria-label="The ping">
        {rt.reduced && (
          <p className="w2-ping-note" role="status">
            A swing moves the whole view. You asked for less motion, so this one stays low and gentle.
          </p>
        )}
        <p className="w2-ping-help">
          Press at the bottom of the swing to go higher. Let go to slow down.
          <span className="w2-ping-height"> Height {height}°</span>
        </p>
        <div className="w2-ping-row">
          <button type="button" className="btn hud-btn" onClick={() => ping.setState({ view: view === 'seat' ? 'behind' : 'seat' })}>
            {view === 'seat' ? 'View from behind' : 'View from the seat'}
          </button>
          <PumpButton />
          <button type="button" className="btn hud-btn" onClick={getOff}>
            Get off
          </button>
        </div>
      </div>
    );
  if (!near || busy) return null;
  return (
    <div className="w2-ping w2-ping-ask">
      <button
        type="button"
        className="btn w2-ping-ride"
        aria-keyshortcuts="E Enter"
        onClick={() => {
          audio.unlock();
          getOn();
        }}
      >
        Ride the ping
      </button>
    </div>
  );
}
