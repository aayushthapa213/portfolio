interface Props {
  href: string;
  primary?: boolean;
  onClick?: React.MouseEventHandler<HTMLAnchorElement>;
  children: React.ReactNode;
}

export function ButtonLink({ href, primary, onClick, children }: Props) {
  return (
    <a href={href} className={primary ? 'btn btn-primary' : 'btn'} onClick={onClick}>
      {children}
    </a>
  );
}
