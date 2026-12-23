/** The captain's comparison switch for the background: ?bg=b or c becomes data-bg on <html>. Without it: a. */
export function applySkin(search = location.search, root = document.documentElement) {
  const bg = new URLSearchParams(search).get('bg');
  if (bg === 'b' || bg === 'c') root.dataset.bg = bg;
}
