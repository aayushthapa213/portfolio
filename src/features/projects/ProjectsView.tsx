import { Page } from '../../components/Page.tsx';
import { content } from '../../data/content.ts';
import { ProjectGrid } from './ProjectGrid.tsx';

export function ProjectsView() {
  return (
    <Page title="Projects" intro="Each project opens a case study with its status, links and limits.">
      <ProjectGrid projects={content.projects} />
    </Page>
  );
}
