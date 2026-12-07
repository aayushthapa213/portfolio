import { Value } from '../../components/accessibility/Value.tsx';
import { Page } from '../../components/Page.tsx';
import { content } from '../../data/content.ts';
import { EducationTimeline, SkillGroups } from './Background.tsx';

export function SkillsView() {
  return (
    <Page title="Skills & Background" intro="Skills are grouped by the evidence behind them.">
      <h2 className="section-heading">Education</h2>
      <EducationTimeline />
      <h2 className="section-heading">Skills</h2>
      <SkillGroups />
      <h2 className="section-heading">Certificates</h2>
      <p>
        <Value field={content.profile.certificates} />
      </p>
    </Page>
  );
}
