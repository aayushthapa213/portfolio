import { Page } from '../../components/Page.tsx';
import { content } from '../../data/content.ts';
import { ProjectGrid } from './ProjectGrid.tsx';

export function ProjectsView() {
  return (
    <Page title="My projects" intro="Open a case study to see where each one stands: status, links and limits.">
      <ProjectGrid projects={content.projects} />
    </Page>
  );
}
