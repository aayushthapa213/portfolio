interface Props {
  href: string;
  primary?: boolean;
  download?: boolean;
  onClick?: React.MouseEventHandler<HTMLAnchorElement>;
  children: React.ReactNode;
}

export function ButtonLink({ href, primary, download, onClick, children }: Props) {
  return (
    <a href={href} download={download} className={primary ? 'btn btn-primary' : 'btn'} onClick={onClick}>
      {children}
    </a>
  );
}
