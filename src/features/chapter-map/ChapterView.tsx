import { useEffect } from 'react';
import { Value } from '../../components/accessibility/Value.tsx';
import { enterWorld } from '../../components/navigation/enterWorld.ts';
import { Page } from '../../components/Page.tsx';
import { BUILT_3D } from '../../data/chapters.ts';
import { content } from '../../data/content.ts';
import { isShown, skillsByEvidence, valueOf } from '../../data/select.ts';
import type { Approved, ChapterId } from '../../data/types.ts';
import { experienceStore, useExperience } from '../../stores/experienceStore.ts';
import { chapterHash } from '../../utils/nav.ts';
import { Contact } from '../contact/Contact.tsx';
import { ProjectGrid } from '../projects/ProjectGrid.tsx';
import { ResumeActions } from '../resume/ResumeActions.tsx';
import { EducationTimeline, SkillGroups } from '../skills/Background.tsx';

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="section-heading mt-14 mb-5 border-t border-hairline pt-8">{title}</h2>
      {children}
    </section>
  );
}

function Field({ title, field }: { title: string; field: Approved<string> | Approved<string[]> }) {
  if (!isShown(field)) return null;
  return (
    <Block title={title}>
      <p>
        <Value field={field} />
      </p>
    </Block>
  );
}

/** The 2D version of each chapter: its purpose plus the related content. */
function Body({ id }: { id: ChapterId }) {
  const { profile, projects } = content;
  switch (id) {
    case 'prologue':
      return <Field title="Introduction" field={profile.summary} />;
    case 'origins':
      return (
        <>
          <Field title="Background" field={profile.origin} />
          <Block title="Education">
            <EducationTimeline />
          </Block>
          <Field title="Interests" field={profile.interests} />
        </>
      );
    case 'craft':
      return (
        <>
          <Block title="Education">
            <EducationTimeline />
          </Block>
          <Block title="Skills">
            <SkillGroups />
          </Block>
          <Field title="Engineering approach" field={profile.approach} />
        </>
      );
    case 'creations':
      return (
        <Block title="Projects">
          <ProjectGrid projects={projects} level={3} />
        </Block>
      );
    case 'unmapped': {
      const experiments = projects.filter((p) => ['Experiment', 'Concept'].includes(valueOf(p.status) ?? ''));
      return (
        <>
          {skillsByEvidence(content.skills, 'Currently exploring').length > 0 && (
            <Block title="Areas">
              <SkillGroups labels={['Currently exploring']} />
            </Block>
          )}
          {experiments.length > 0 && (
            <Block title="Experiments">
              <ProjectGrid projects={experiments} level={3} />
            </Block>
          )}
        </>
      );
    }
    case 'horizon':
      return (
        <>
          <Field title="Values" field={profile.values} />
          <Field title="Interests" field={profile.interests} />
          <Field title="Future direction" field={profile.direction} />
        </>
      );
    case 'finale':
      return (
        <>
          <Field title="Summary" field={profile.summary} />
          <Block title="Résumé">
            <ResumeActions />
          </Block>
          <Block title="Projects">
            <p>
              <a className="link inline-flex min-h-11 items-center" href="#projects">
                All projects and case studies
              </a>
            </p>
          </Block>
          <Block title="Contact">
            <Contact />
          </Block>
        </>
      );
  }
}

export function ChapterView({ id }: { id: ChapterId }) {
  const index = content.chapters.findIndex((c) => c.id === id);
  const chapter = content.chapters[index];
  const previous = content.chapters[index - 1];
  const next = content.chapters[index + 1];
  const first = content.chapters[0];

  useEffect(() => experienceStore.getState().setChapter(id), [id]);
  const canRender3d = useExperience((s) => s.canRender3d);

  if (!chapter) return null;
  return (
    <Page index={chapter.label} title={chapter.title} intro={chapter.purpose}>
      {!BUILT_3D.includes(id) && (
        <p className="notice mb-8">
          3D scene coming. This chapter is text for now.{' '}
          {canRender3d && (
            <a className="link inline-flex min-h-11 items-center" href="#journey" data-enter-world onClick={enterWorld}>
              Go to the 3D journey
            </a>
          )}
        </p>
      )}
      <Body id={id} />
      <nav aria-label="Chapters" className="mt-14 flex flex-wrap gap-3 border-t border-hairline pt-6">
        {previous && (
          <a className="btn" href={chapterHash(previous.id)}>
            Previous: {previous.label}
          </a>
        )}
        <a className="btn" href="#chapters">
          All chapters
        </a>
        {next ? (
          <a className="btn btn-primary" href={chapterHash(next.id)}>
            Next: {next.label}
          </a>
        ) : (
          first && (
            <a className="btn btn-primary" href={chapterHash(first.id)}>
              Restart the journey
            </a>
          )
        )}
      </nav>
    </Page>
  );
}
