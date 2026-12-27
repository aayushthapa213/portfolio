import { Fragment } from 'react';
import { Value } from '../../components/accessibility/Value.tsx';
import { content } from '../../data/content.ts';
import { isShown, repoLinks, skillsByEvidence, textOf, valueOf } from '../../data/select.ts';
import { EVIDENCE_LABELS } from '../../data/types.ts';
import { journey } from '../interview/brain/journey.ts';
import { ROLE } from '../interview/facts.ts';

const bare = (url: string) => url.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '');
/** A long address may wrap after a slash or an underscore, never inside a word. */
const breakable = (words: string) => words.split(/(?<=[/_])/).map((piece, i) => <Fragment key={i}>{i > 0 && <wbr />}{piece}</Fragment>);
const A = ({ href, children }: { href: string; children: string }) => (
  <a className="link inline-flex min-h-11 items-center" href={href} {...(href.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
    <span>{breakable(children)}</span>
  </a>
);

/** The résumé: one page to read or to print, built from the same data as the site. */
export function Resume() {
  const { profile, projects, skills } = content;
  const education = content.education.filter((e) => e.id !== 'primary'); // the site tells the whole road; a résumé starts later
  const work = journey.filter((e) => e.kind === 'work').reverse();
  const visibleProjects = projects.filter((p) => isShown(p.name) || isShown(p.summary) || isShown(p.contribution) || isShown(p.stack));
  const visibleSkillGroups = EVIDENCE_LABELS.map((label) => ({ label, skills: skillsByEvidence(skills, label) })).filter(
    (group) => group.skills.length > 0,
  );
  const email = valueOf(profile.email);
  const github = valueOf(profile.github);
  const linkedin = valueOf(profile.linkedin);
  const pdf = valueOf(profile.resumePdf);
  return (
    <div className="wrap py-8 sm:py-12">
      <article className="cv max-w-3xl">
        <h1 tabIndex={-1} className="display">
          {textOf(profile.name)}
        </h1>
        {isShown(profile.headline) && (
          <p className="mt-3">
            <Value field={profile.headline} />
          </p>
        )}
        <p>{ROLE}</p>
        <div className="no-print mt-6 flex flex-wrap gap-4">
          {pdf && (
            <a className="btn btn-primary" href={pdf} download>
              Download résumé (PDF)
            </a>
          )}
          <button type="button" className={pdf ? 'btn' : 'btn btn-primary'} onClick={() => window.print()}>
            Print or save as PDF
          </button>
        </div>
        <ul className="cv-line">
          {isShown(profile.location) && (
            <li className="flex min-h-11 items-center">
              <Value field={profile.location} />
            </li>
          )}
          {email && <li><A href={`mailto:${email}`}>{email}</A></li>}
          {github && <li><A href={github}>{bare(github)}</A></li>}
          {linkedin && <li><A href={linkedin}>{bare(linkedin)}</A></li>}
        </ul>

        {isShown(profile.summary) && (
          <>
            <h2>Summary</h2>
            <p>
              <Value field={profile.summary} />
            </p>
          </>
        )}

        {work.length > 0 && <h2>Work</h2>}
        {work.map((e) => (
          <section key={e.id}>
            <h3>{e.title}</h3>
            <p>{[e.org, e.when.replace(/^About/, 'about')].filter(Boolean).join(', ')}</p>
          </section>
        ))}

        {visibleProjects.length > 0 && <h2>Projects</h2>}
        {visibleProjects.map((p) => (
          <section key={p.slug}>
            {isShown(p.name) && (
              <h3>
                <Value field={p.name} />
              </h3>
            )}
            {[p.summary, p.contribution, p.stack].map(
              (field, i) =>
                isShown(field) && (
                  <p key={i}>
                    <Value field={field} />
                  </p>
                ),
            )}
            {[...repoLinks(p).map(({ url }) => url), valueOf(p.liveUrl)].map((url) => url && <p key={url}><A href={url}>{bare(url)}</A></p>)}
          </section>
        ))}

        {education.length > 0 && <h2>Education</h2>}
        {education.map((e) => {
          const place = [e.institution, e.place].map(textOf).filter(Boolean).join(', ');
          const years = [e.start, e.end].map(textOf).filter(Boolean).join(' to ');
          return (
            <section key={e.id}>
              <h3>
                <Value field={e.qualification} />
              </h3>
              <p>{[place, years].filter(Boolean).join(', ')}</p>
            </section>
          );
        })}

        {visibleSkillGroups.length > 0 && <h2>Skills</h2>}
        <dl>
          {visibleSkillGroups.map(({ label, skills: groupSkills }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{groupSkills.map((s) => s.name).join(', ')}</dd>
            </div>
          ))}
        </dl>
      </article>
    </div>
  );
}
