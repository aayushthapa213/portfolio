import { isGoPlace, type GoPlace } from '../src/features/chat/intents.ts';

/**
 * Splits streamed model text into visible text and the goTo marker. Text from a "[" onwards is held back until it is
 * clear whether it is a marker, so a visitor never sees (or hears) half of one. Unknown ids are dropped.
 */
export function markerFilter() {
  let held = '';
  let place: GoPlace | null = null;
  const take = (final: boolean): string => {
    let out = '';
    for (;;) {
      const open = held.indexOf('[');
      if (open < 0) {
        out += held;
        held = '';
        return out;
      }
      out += held.slice(0, open);
      held = held.slice(open);
      const close = held.indexOf(']');
      if (close < 0) {
        if (final) held = '';
        else if (held.length > 80) {
          out += held;
          held = '';
        }
        return out;
      }
      let end = close + 1;
      if (held[end] === ']') end++;
      else if (!final && end === held.length && held.startsWith('[[')) return out; // the second "]" may still come
      const marker = held.slice(0, end);
      // Models sometimes write [[projects]] without the tool name; double brackets alone are enough to mean a marker.
      const m = /^(?:\[\[\s*(?:goTo\s*[:(]\s*)?|\[\s*goTo\s*[:(]\s*)["']?([a-z:-]+)["']?\s*\)?\s*\]+$/i.exec(marker);
      if (m) {
        const id = m[1]!.toLowerCase();
        if (!place && isGoPlace(id)) place = id;
      } else out += marker;
      held = held.slice(end);
    }
  };
  return {
    push(delta: string): string {
      held += delta;
      return take(false);
    },
    end(): { text: string; place: GoPlace | null } {
      const text = take(true);
      return { text, place };
    },
  };
}
