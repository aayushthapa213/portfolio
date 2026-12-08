/**
 * The end of the journey, in plain HTML: it needs neither the canvas nor the pavilion model. Owner content comes
 * through the same components as the 2D views, so a TODO field never becomes a link.
 */
import { Value } from '../components/accessibility/Value.tsx';
import { ButtonLink } from '../components/buttons/ButtonLink.tsx';
import { BUILT_3D } from '../data/chapters.ts';
import { content } from '../data/content.ts';
import type { ChapterId } from '../data/types.ts';
import { Contact } from '../features/contact/Contact.tsx';
import { ResumeActions } from '../features/resume/ResumeActions.tsx';
import { chapterHash } from '../utils/nav.ts';

interface Props {
  /** Moves the camera to a chapter's first shot. */
  onChapter: (id: ChapterId) => void;
  onRestart: () => void;
}

export function FinalePanel({ onChapter, onRestart }: Props) {
  return (
    <div className="space-y-5">
      <p>
        <Value field={content.profile.summary} />
      </p>
      <ResumeActions />
      <ButtonLink href="#projects">See the projects</ButtonLink>
      <Contact />
      <button type="button" className="btn btn-primary" onClick={onRestart}>
        Restart the journey
      </button>
      <nav aria-label="Chapters">
        <ol className="divide-y divide-hairline border-y border-hairline">
          {content.chapters.map((c) => (
            <li key={c.id}>
              {BUILT_3D.includes(c.id) ? (
                <button
                  type="button"
                  className="flex min-h-11 w-full cursor-pointer items-center gap-3 text-left hover:underline"
                  onClick={() => onChapter(c.id)}
                >
                  <span className="meta w-24 shrink-0">{c.label}</span> {c.title}
                </button>
              ) : (
                <a className="flex min-h-11 items-center gap-3 text-stone hover:underline" href={chapterHash(c.id)}>
                  <span className="meta w-24 shrink-0">{c.label}</span> {c.title} (text only)
                </a>
              )}
            </li>
          ))}
        </ol>
      </nav>
    </div>
  );
}
