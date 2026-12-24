import { Page } from '../../components/Page.tsx';
import { content } from '../../data/content.ts';
import { valueOf } from '../../data/select.ts';
import { ProjectGrid } from './ProjectGrid.tsx';

const COUNT = ['None', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight'];

export function ProjectsView() {
  const live = content.projects.filter((p) => valueOf(p.liveUrl)).length;
  return (
    <Page title="My projects" intro={`Open a case study for the details. ${COUNT[live] ?? live} of them are live.`}>
      <ProjectGrid projects={content.projects} />
    </Page>
  );
}
