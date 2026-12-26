/** What the résumé PDF was made from, so a check can tell when it is out of date (tests/unit/resume-pdf.test.tsx). */

export interface PrintedLine {
  tag: string;
  text: string;
  href: string;
}

/** Every line the printed page shows, in order. It also runs inside the browser as text, so it may use nothing outside itself. */
export function printedLines(cv: Element): PrintedLine[] {
  return [...cv.querySelectorAll('h1, h2, h3, p, li, dt, dd, a')]
    .filter((e) => !e.closest('.no-print'))
    .map((e) => ({ tag: e.tagName.toLowerCase(), text: (e.textContent ?? '').replace(/\s+/g, ' ').trim(), href: e.getAttribute('href') ?? '' }));
}

/** The print rules of global.css: they decide how the pages look. */
export function printRules(css: string): string {
  const at = css.indexOf('@media print');
  if (at < 0) throw new Error('global.css has no print rules');
  return css.slice(at).replace(/\r\n/g, '\n').trim();
}
