/** The captain's comparison switches. ?tone=espresso or slate becomes data-tone (without it: graphite). The background: ?bg=a or b becomes data-bg on <html>. Without it: c, the painted wall. */
export function applySkin(search = location.search, root = document.documentElement) {
  const query = new URLSearchParams(search);
  const tone = query.get('tone');
  if (tone === 'espresso' || tone === 'slate') root.dataset.tone = tone;
  const bg = query.get('bg');
  if (bg === 'a' || bg === 'b') root.dataset.bg = bg;
}
