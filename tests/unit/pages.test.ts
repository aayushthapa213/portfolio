import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { sitemap } from '../../scripts/fallback.ts';
import { addressOf, projectPage } from '../../scripts/pages.ts';
import { valueOf } from '../../src/data/approved.ts';
import { CAVEAT, SECTIONS, sharePath, shotPath } from '../../src/data/caseStudy.ts';
import { content } from '../../src/data/content.ts';

const index = readFileSync('index.html', 'utf8');
const { projects } = content;
const pages = projects.map((p) => ({ p, html: projectPage(index, p) }));
const plain = (html: string) => html.replace(/&lt;/g, '<').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const all = (html: string, re: RegExp) => [...html.matchAll(re)].map((m) => plain(m[1]!));

/** Width and height from the JPEG itself. */
function jpegSize(file: string): [number, number] {
  const b = readFileSync(file);
  for (let i = 2; i < b.length; i += 2 + b.readUInt16BE(i + 2)) {
    const marker = b[i + 1]!;
    if (marker >= 0xc0 && marker <= 0xc3) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
  }
  throw new Error(`${file} is not a JPEG`);
}

describe('the static page of each project', () => {
  it.each(pages)('$p.slug has its own title, address, words and picture', ({ p, html }) => {
    const title = `${valueOf(p.name)} | Aayush Thapa`;
    const address = `https://aayush04.com.np/projects/${p.slug}/`;
    expect(all(html, /<title>([^<]*)<\/title>/g)).toEqual([title]);
    expect(all(html, /(?:og|twitter):title" content="([^"]*)"/g)).toEqual([title, title]);
    expect(all(html, /rel="canonical" href="([^"]*)"/g)).toEqual([address]);
    expect(all(html, /og:url" content="([^"]*)"/g)).toEqual([address]);
    expect(new Set(all(html, /description"\s+content="([^"]*)"/g))).toEqual(new Set([valueOf(p.summary)]));

    const images = all(html, /(?:og|twitter):image" content="([^"]*)"/g);
    const image = `https://aayush04.com.np/${sharePath(p.slug) ?? 'images/share-aayush.jpg'}`;
    expect(images).toEqual([image, image]);
    const size = jpegSize(`public/${image.slice('https://aayush04.com.np/'.length)}`);
    expect(all(html, /og:image:(?:width|height)" content="(\d+)"/g).map(Number)).toEqual(size);
  });

  it.each(pages)('$p.slug says without JavaScript what the dialog says, and nothing it leaves out', ({ p, html }) => {
    const body = plain(html.slice(html.indexOf('<body>')));
    for (const [key, heading] of SECTIONS) {
      const value = valueOf<string | string[]>(p[key]);
      expect(body.includes(`<h2>${heading}</h2>`), heading).toBe(value !== null);
      if (value) expect(body).toContain(`<p>${Array.isArray(value) ? value.join(', ') : value}</p>`);
    }
    if (CAVEAT[p.slug]) expect(body).toContain(`<p>${CAVEAT[p.slug]}</p>`);
    if (shotPath(p.slug)) expect(existsSync(`public/${shotPath(p.slug)}`)).toBe(true);
    expect(html).not.toMatch(/undefined|TODO/);
    const status = valueOf(p.status);
    if (status) expect(body).not.toContain(`>${status}<`);
    expect(JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1]!)).toMatchObject({ '@type': 'WebPage', url: addressOf(p) });
    // The content policy blocks a script written in the page; the JSON-LD is data and the app is a file.
    expect(html.match(/<script(?![^>]*(?:ld\+json|src=))/)).toBeNull();
  });

  it('uses the base of the preview copy for addresses inside the site, and never for the canonical', () => {
    const html = projectPage(index, projects[0]!, '/portfolio/');
    expect(html).toContain('<img src="/portfolio/images/demos/');
    expect(html).toContain('<a href="/portfolio/projects/lamjung-drop/">');
    expect(html).toContain('rel="canonical" href="https://aayush04.com.np/projects/');
  });

  it('is in the sitemap (if this fails: node scripts/write-fallback.mjs)', () => {
    const xml = readFileSync('public/sitemap.xml', 'utf8').replace(/\r\n/g, '\n');
    expect(xml).toBe(sitemap(xml));
    expect(all(xml, /<loc>([^<]*)<\/loc>/g)).toEqual(['https://aayush04.com.np/', ...projects.map((p) => `https://aayush04.com.np/projects/${p.slug}/`)]);
  });
});
