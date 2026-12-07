export function ExternalLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a className="link inline-flex min-h-11 items-center gap-1" href={href} target="_blank" rel="noopener noreferrer">
      {children}
      <span aria-hidden="true"> ↗</span>
      <span className="sr-only"> (opens in new tab)</span>
    </a>
  );
}
