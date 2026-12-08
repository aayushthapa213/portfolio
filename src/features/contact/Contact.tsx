import { ExternalLink } from '../../components/accessibility/ExternalLink.tsx';
import { TodoMark } from '../../components/accessibility/Value.tsx';
import { content } from '../../data/content.ts';
import { valueOf } from '../../data/select.ts';

const bare = (url: string) => url.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '');

/** Plain links only: no form, no backend. A TODO field is text, never a dead link. */
export function Contact() {
  const github = valueOf(content.profile.github);
  const linkedin = valueOf(content.profile.linkedin);
  const email = valueOf(content.profile.email);
  const rows = [
    ['GitHub', github && <ExternalLink href={github}>{bare(github)}</ExternalLink>],
    ['LinkedIn', linkedin && <ExternalLink href={linkedin}>{bare(linkedin)}</ExternalLink>],
    [
      'Email',
      email && (
        <a className="link inline-flex min-h-11 items-center" href={`mailto:${email}`}>
          {email}
        </a>
      ),
    ],
  ] as const;
  return (
    <dl className="divide-y divide-hairline border-y border-hairline">
      {rows.map(([label, value]) => (
        <div key={label} className="py-5">
          <dt className="font-mono text-xs text-stone">{label}</dt>
          <dd className="font-display text-xl break-all sm:text-3xl">{value || <TodoMark />}</dd>
        </div>
      ))}
    </dl>
  );
}
