interface Props {
  /** Chapter number or similar metadata above the title. */
  index?: string;
  title: string;
  intro?: string;
  children: React.ReactNode;
}

/** Standard view frame: one focusable h1. */
export function Page({ index, title, intro, children }: Props) {
  return (
    <div className="wrap py-14 sm:py-24">
      {index && <p className="meta mb-4">{index}</p>}
      <h1 tabIndex={-1} className="display max-w-4xl">
        {title}
      </h1>
      {intro && <p className="mt-6 max-w-xl text-stone">{intro}</p>}
      <div className="mt-14 sm:mt-20">{children}</div>
    </div>
  );
}
