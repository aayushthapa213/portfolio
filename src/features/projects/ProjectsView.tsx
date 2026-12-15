import { Page } from '../../components/Page.tsx';
import { content } from '../../data/content.ts';
import { ProjectGrid } from './ProjectGrid.tsx';

export function ProjectsView() {
  return (
    <Page title="My projects" intro="Open a case study to see each one, with its live link.">
      <ProjectGrid projects={content.projects} />
    </Page>
  );
}
