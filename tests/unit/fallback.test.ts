import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fallback, fallbackText, person, ROLE, SLUGS } from '../../scripts/fallback.ts';
import { content } from '../../src/data/content.ts';
import { valueOf } from '../../src/data/select.ts';
import * as facts from '../../src/features/interview/facts.ts';

const html = readFileSync('index.html', 'utf8').replace(/\r\n/g, '\n');
const { profile } = content;

describe('what index.html says without JavaScript', () => {
  it('is written from src/data (if this fails: node scripts/write-fallback.mjs)', () => {
    expect(html).toBe(fallback(html));
    expect(ROLE).toBe(facts.ROLE);
    expect(SLUGS).toEqual([...facts.STAGE_SLUGS]);
  });

  it('holds the title, the role line, the four projects with live links, email and LinkedIn', () => {
    const doc = fallbackText();
    for (const fact of [facts.TITLE, facts.ROLE, valueOf(profile.email)!, valueOf(profile.linkedin)!]) expect(doc).toContain(fact);
    for (const p of facts.stageProjects()) {
      expect(doc).toContain(`<a href="${p.url}">${p.name}</a>`);
      expect(doc).toContain(p.summary);
    }
    expect(doc).not.toMatch(/undefined|TODO|"">/);
  });

  it('stays hidden while the scripts load and shows without them', () => {
    expect(html).toMatch(/#first-more\{height:0;overflow:hidden;visibility:hidden;animation:first-more 0s 10s forwards\}/);
    expect(html).toMatch(/<noscript><style>#first-more\{height:auto;/);
  });

  it('describes him in JSON-LD with the same facts', () => {
    const json = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1]!);
    expect(json).toEqual(person());
    expect(json).toMatchObject({
      '@type': 'ProfilePage',
      mainEntity: {
        '@type': 'Person',
        name: 'Aayush Thapa',
        jobTitle: facts.TITLE,
        url: html.match(/rel="canonical" href="([^"]+)"/)![1],
        sameAs: [valueOf(profile.github), valueOf(profile.linkedin)],
        knowsAbout: content.skills.map((s) => s.name),
      },
    });
  });
});
