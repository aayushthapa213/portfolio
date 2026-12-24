import { homeHref } from '../utils/nav.ts';

/** The way back to the landing, first thing on every reading page. */
export function BackLink() {
  return (
    <p className="no-print wrap pt-6">
      <a className="link inline-flex min-h-11 items-center gap-2 text-small font-medium" href={homeHref()}>
        <span aria-hidden="true">←</span> Back to the start
      </a>
    </p>
  );
}
