import { ChapterMap } from '../features/chapter-map/ChapterMap.tsx';
import { ChapterView } from '../features/chapter-map/ChapterView.tsx';
import { ContactView } from '../features/contact/ContactView.tsx';
import { ProjectsView } from '../features/projects/ProjectsView.tsx';
import { ResumePrint } from '../features/resume/ResumePrint.tsx';
import { ResumeView } from '../features/resume/ResumeView.tsx';
import { SkillsView } from '../features/skills/SkillsView.tsx';
import type { Route } from '../utils/nav.ts';
import { Home } from './Home.tsx';

/** One view at a time, each with exactly one h1. */
export function RouteView({ route }: { route: Route }) {
  switch (route.view) {
    case 'home':
      return <Home />;
    case 'projects':
      return <ProjectsView />;
    case 'skills':
      return <SkillsView />;
    case 'chapters':
      return route.chapter ? <ChapterView id={route.chapter} /> : <ChapterMap />;
    case 'resume':
      return route.print ? <ResumePrint /> : <ResumeView />;
    case 'contact':
      return <ContactView />;
    case 'journey':
      // The text of the Prologue. The 3D stage, when allowed, sits above it (ExperienceHost).
      return <ChapterView id="prologue" />;
  }
}
