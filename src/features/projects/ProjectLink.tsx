import { openProject, projectHref } from '../../utils/nav.ts';

interface Props {
  slug: string;
  className?: string;
  label?: string;
  /** Runs just before the case study opens over this page. */
  onOpen?: () => void;
  children: React.ReactNode;
}

/** A real link to the project's own page; a plain click adds a history entry that Esc and Back can undo. */
export function ProjectLink({ slug, className, label, onOpen, children }: Props) {
  return (
    <a
      href={projectHref(slug)}
      className={className}
      aria-label={label}
      data-project-link={slug}
      onClick={(e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        onOpen?.();
        openProject(slug);
      }}
    >
      {children}
    </a>
  );
}
