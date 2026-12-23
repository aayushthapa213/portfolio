/** The captain's comparison switch for the background: ?bg=a or b becomes data-bg on <html>. Without it: c, the painted wall. */
export function applySkin(search = location.search, root = document.documentElement) {
  const bg = new URLSearchParams(search).get('bg');
  if (bg === 'a' || bg === 'b') root.dataset.bg = bg;
}
