import { Value } from '../../components/accessibility/Value.tsx';
import { Page } from '../../components/Page.tsx';
import { content } from '../../data/content.ts';
import { isShown } from '../../data/select.ts';
import { EducationTimeline, SkillGroups } from './Background.tsx';

export function SkillsView() {
  return (
    <Page title="My background" intro="Where I studied, and my skills grouped by the evidence behind them.">
      <section className="split">
        <h2 className="section-heading">Education</h2>
        <EducationTimeline />
      </section>
      {content.skills.length > 0 && (
        <section className="border-t border-hairline pt-8 pb-16 sm:pb-24">
          <h2 className="section-heading mb-8">Skills</h2>
          <SkillGroups />
        </section>
      )}
      {isShown(content.profile.certificates) && (
        <section className="split">
          <h2 className="section-heading">Certificates</h2>
          <p>
            <Value field={content.profile.certificates} />
          </p>
        </section>
      )}
    </Page>
  );
}
