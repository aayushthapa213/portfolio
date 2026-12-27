/**
 * What index.html says before any JavaScript runs, for link previews, search and AI crawlers and for a visitor whose
 * scripts never arrive: the same facts as the page, taken from the same data.
 */
import { projectPath } from '../src/data/caseStudy.ts';
import { content } from '../src/data/content.ts';
import { TODO, type Approved } from '../src/data/types.ts';

export const SITE = 'https://aayush04.com.np/';
/** The landing's role line (ROLE) and its four projects (STAGE_SLUGS) in facts.ts, which Node cannot load by itself. */
export const ROLE = 'Open to AI engineering and development roles';
export const SLUGS = ['buildmypc', 'lamjung-drop', 'shopit-nepal', 'ird-coupon-checker'];

export const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const { profile } = content;
/** Only approved fields: one that is still TODO says nothing. */
const say = (field: Approved<string>) => (field === TODO ? '' : field.value);

export function fallbackText(): string {
  const link = (href: string, words: string) => `<a href="${escape(href)}">${escape(words)}</a>`;
  const projects = SLUGS.map((slug) => content.projects.find((p) => p.slug === slug)!);
  const email = say(profile.email);
  return [
    `<p>${escape(say(profile.headline))}</p>`,
    `<p>${escape(ROLE)}</p>`,
    '<h2>Projects</h2>',
    '<ul>',
    ...projects.map((p) => `  <li>${link(say(p.liveUrl), say(p.name))}: ${escape(say(p.summary))}</li>`),
    '</ul>',
    '<h2>Case studies</h2>',
    '<ul>',
    ...content.projects.map((p) => `  <li>${link(`/${projectPath(p.slug)}`, say(p.name))}</li>`),
    '</ul>',
    '<h2>Contact</h2>',
    `<p>${link(`mailto:${email}`, email)}</p>`,
    `<p>${link(say(profile.linkedin), 'LinkedIn profile')}</p>`,
  ].join('\n');
}

export function person(): object {
  return {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    url: SITE,
    mainEntity: {
      '@type': 'Person',
      name: say(profile.name),
      url: SITE,
      jobTitle: say(profile.headline),
      sameAs: [say(profile.github), say(profile.linkedin)],
      knowsAbout: content.skills.map((s) => s.name),
    },
  };
}

/** "<" cannot end the script early. */
export const jsonLd = (data: object) => `<script type="application/ld+json">\n${JSON.stringify(data, null, 2).replace(/</g, '\\u003c')}\n</script>`;

/** Every page of the site: the home page as it stands in the file, then one entry for each project. */
export const sitemap = (xml: string): string => {
  const home = xml.replace(/\r\n/g, '\n').replace(/(<\/url>\n)[\s\S]*/, '$1');
  return `${home}${content.projects.map((p) => `  <url>\n    <loc>${SITE}${projectPath(p.slug)}</loc>\n  </url>\n`).join('')}</urlset>\n`;
};

const between = (html: string, name: string, indent: string, body: string) => {
  const re = new RegExp(`(<!-- ${name}: [^\\n]*-->)[\\s\\S]*?(\\n[ ]*<!-- /${name} -->)`);
  if (!re.test(html)) throw new Error(`index.html has no ${name} markers`);
  return html.replace(re, (_, open: string, close: string) => `${open}\n${body.replace(/^/gm, indent)}${close}`);
};

export const fallback = (html: string): string =>
  between(
    between(html.replace(/\r\n/g, '\n'), 'facts', '          ', fallbackText()),
    'person',
    '    ',
    jsonLd(person()),
  );
