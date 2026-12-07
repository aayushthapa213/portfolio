export function ButtonLink({ href, primary, children }: { href: string; primary?: boolean; children: React.ReactNode }) {
  return (
    <a href={href} className={primary ? 'btn btn-primary' : 'btn'}>
      {children}
    </a>
  );
}
