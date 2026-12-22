/**
 * The captain's comparison switches: ?font=b or c, ?palette=p2 or p3. Each becomes one attribute on <html>
 * (data-font, data-palette), which interview.css reads. Without them: pair A, palette P1.
 */
export function applySkin(search = location.search, root = document.documentElement) {
  const q = new URLSearchParams(search);
  const font = q.get('font');
  const palette = q.get('palette');
  if (font === 'b' || font === 'c') root.dataset.font = font;
  if (palette === 'p2' || palette === 'p3') root.dataset.palette = palette;
}
