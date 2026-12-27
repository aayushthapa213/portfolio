/**
 * The static page of each project, at projects/<slug>/: its own title, link preview and JSON-LD, and the whole case study
 * for search engines and visitors without JavaScript. With JavaScript on, the app takes over and opens the same case study.
 * Everything is read from src/data; a field that is still TODO says nothing, and the status is never printed.
 */
import { repoLinks, valueOf } from '../src/data/approved.ts';
import { CAVEAT, LIVE_DEMO, PRIVATE_REPOSITORY, projectPath, SECTIONS, sharePath, shotAlt, shotPath } from '../src/data/caseStudy.ts';
import { content } from '../src/data/content.ts';
import type { Project } from '../src/data/types.ts';
import { escape, jsonLd, SITE } from './fallback.ts';

const ME = valueOf(content.profile.name)!;
const nameOf = (p: Project) => valueOf(p.name) ?? p.slug;
export const titleOf = (p: Project) => `${nameOf(p)} | ${ME}`;
export const addressOf = (p: Project) => SITE + projectPath(p.slug);

/** Swaps exactly one piece of the page; a template that has changed shape stops the build. */
function swap(html: string, piece: RegExp, to: string): string {
  if (!piece.test(html)) throw new Error(`index.html has nothing like ${piece}`);
  return html.replace(piece, () => to);
}
const meta = (html: string, key: string, value: string) => {
  const attr = key.startsWith('og:') ? 'property' : 'name';
  return swap(html, new RegExp(`<meta\\s+${attr}="${key}"\\s+content="[^"]*"\\s*/>`), `<meta ${attr}="${key}" content="${escape(value)}" />`);
};

function caseStudy(p: Project, base: string): string {
  const link = (href: string, words: string) => `<a href="${escape(href)}">${escape(words)}</a>`;
  const live = valueOf(p.liveUrl);
  const code = repoLinks(p);
  const links = [
    ...(live ? [link(live, LIVE_DEMO)] : []),
    ...code.map((r) => link(r.url, r.name)),
    ...(valueOf(p.repo)?.visibility === 'private' ? [PRIVATE_REPOSITORY] : []),
  ];
  const shot = shotPath(p.slug);
  const lines = [
    `<h1>${escape(nameOf(p))}</h1>`,
    `<p><a href="${base}" style="text-decoration:underline;text-underline-offset:4px">${escape(ME)}</a></p>`,
    '<div id="first-more">',
    ...(CAVEAT[p.slug] ? [`<p>${escape(CAVEAT[p.slug]!)}</p>`] : []),
    ...(links.length ? ['<ul>', ...links.map((l) => `  <li>${l}</li>`), '</ul>'] : []),
    ...(shot ? [`<img src="${base}${shot}" width="1440" height="900" alt="${escape(shotAlt(nameOf(p)))}" style="max-width:100%;height:auto" />`] : []),
    ...SECTIONS.flatMap(([key, title]) => {
      const value = valueOf<string | string[]>(p[key]);
      return value === null ? [] : [`<h2>${title}</h2>`, `<p>${escape(Array.isArray(value) ? value.join(', ') : value)}</p>`];
    }),
    '<h2>My other projects</h2>',
    '<ul>',
    ...content.projects.filter((o) => o !== p).map((o) => `  <li>${link(base + projectPath(o.slug), nameOf(o))}</li>`),
    '</ul>',
    '</div>',
  ];
  return lines.join('\n').replace(/^/gm, '        ');
}

/** `author` is of the page. The project itself names no maker: one of them was built together with someone. */
export function projectLd(p: Project): object {
  const share = sharePath(p.slug);
  const live = valueOf(p.liveUrl);
  return {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    url: addressOf(p),
    name: titleOf(p),
    author: { '@type': 'Person', name: ME, url: SITE },
    mainEntity: {
      '@type': 'CreativeWork',
      name: nameOf(p),
      description: valueOf(p.summary) ?? undefined,
      url: live ?? undefined,
      image: share ? SITE + share : undefined,
      keywords: valueOf(p.stack) ?? undefined,
    },
  };
}

/** The page of one project, made from index.html: the built one, so that it loads the built scripts. */
export function projectPage(index: string, p: Project, base = '/'): string {
  const title = titleOf(p);
  const summary = valueOf(p.summary) ?? title;
  const share = sharePath(p.slug);
  let html = index.replace(/\r\n/g, '\n');
  html = swap(html, /<title>[^<]*<\/title>/, `<title>${escape(title)}</title>`);
  html = swap(html, /<link rel="canonical" href="[^"]*" \/>/, `<link rel="canonical" href="${addressOf(p)}" />`);
  html = meta(html, 'description', summary);
  html = meta(html, 'og:url', addressOf(p));
  for (const site of ['og', 'twitter']) {
    html = meta(html, `${site}:title`, title);
    html = meta(html, `${site}:description`, summary);
    // Without a picture of its own the site's stays. Both are JPEG, 1200x630, which index.html already says.
    if (share) {
      html = meta(html, `${site}:image`, SITE + share);
      html = meta(html, `${site}:image:alt`, shotAlt(nameOf(p)));
    }
  }
  html = swap(html, /<!-- person: [\s\S]*?<!-- \/person -->/, jsonLd(projectLd(p)).replace(/\n/g, '\n    '));
  return swap(html, /<main id="first">[\s\S]*?<\/main>/, `<main id="first">\n${caseStudy(p, base)}\n      </main>`);
}
