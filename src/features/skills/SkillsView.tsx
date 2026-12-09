import { Value } from '../../components/accessibility/Value.tsx';
import { Page } from '../../components/Page.tsx';
import { content } from '../../data/content.ts';
import { isShown } from '../../data/select.ts';
import { ResumeActions } from '../resume/ResumeActions.tsx';
import { EducationTimeline, SkillGroups } from './Background.tsx';

export function SkillsView() {
  return (
    <Page title="My skills" intro="Grouped by the evidence behind them: what I built with, and what I practised with.">
      {content.skills.length > 0 && <SkillGroups />}
      {isShown(content.profile.certificates) && (
        <section className="split mt-16">
          <h2 className="section-heading">Certificates</h2>
          <p>
            <Value field={content.profile.certificates} />
          </p>
        </section>
      )}
    </Page>
  );
}

export function EducationView() {
  return (
    <Page title="My education" intro="Where I studied, and my résumé.">
      <EducationTimeline />
      <div className="mt-10">
        <ResumeActions />
      </div>
    </Page>
  );
}
