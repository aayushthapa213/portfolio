import { TodoMark } from '../../components/accessibility/Value.tsx';
import { ButtonLink } from '../../components/buttons/ButtonLink.tsx';
import { content } from '../../data/content.ts';
import { isShown, valueOf } from '../../data/select.ts';

export function ResumeActions() {
  const pdf = valueOf(content.profile.resumePdf);
  return (
    <div className="flex flex-wrap items-center gap-4">
      {pdf ? (
        <ButtonLink href={pdf} primary download>
          Download résumé (PDF)
        </ButtonLink>
      ) : isShown(content.profile.resumePdf) ? (
        <p>
          Résumé PDF: <TodoMark />
        </p>
      ) : null}
      <ButtonLink href="#resume">Open the résumé</ButtonLink>
    </div>
  );
}
