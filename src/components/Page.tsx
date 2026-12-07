interface Props {
  eyebrow?: string;
  title: string;
  intro?: string;
  children: React.ReactNode;
}

/** Standard view frame: one focusable h1. */
export function Page({ eyebrow, title, intro, children }: Props) {
  return (
    <div className="wrap py-12 sm:py-16">
      {eyebrow && <p className="eyebrow">{eyebrow}</p>}
      <h1 tabIndex={-1} className="font-display text-4xl sm:text-5xl">
        {title}
      </h1>
      {intro && <p className="mt-4 max-w-2xl text-mist">{intro}</p>}
      <div className="mt-10">{children}</div>
    </div>
  );
}
