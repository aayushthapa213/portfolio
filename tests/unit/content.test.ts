import { describe, expect, it } from 'vitest';
import { content } from '../../src/data/content.ts';
import { skillGroups } from '../../src/features/interview/facts.ts';
import { countTodos, validateContent } from '../../src/data/schema.ts';
import { repoUrl, valueOf } from '../../src/data/select.ts';
import { TODO, type Content } from '../../src/data/types.ts';

const clone = (): Content => structuredClone(content);
const ok = <T>(value: T) => ({ value, verified: true as const });

describe('skills', () => {
  it('names one tool each and credits only projects whose stack lists it', () => {
    for (const s of content.skills)
      for (const slug of s.projects) {
        const stack = valueOf(content.projects.find((p) => p.slug === slug)!.stack) ?? [];
        expect(stack, `${s.name} on ${slug}`).toContain(s.name);
      }
  });

  it('puts each in exactly one group on the landing, under its own heading', () => {
    const grouped = skillGroups();
    expect(grouped.map((g) => g.title)).toEqual(['Frontend', 'Backend and cloud', 'AI and data', '3D']);
    expect(grouped.flatMap((g) => g.skills.map((s) => s.name)).sort()).toEqual(content.skills.map((s) => s.name).sort());
    expect(grouped[2]!.skills.map((s) => s.name)).toEqual(['Workers AI', 'Tesseract.js', 'Python', 'Pandas', 'scikit-learn', 'TensorFlow / Keras', 'Statsmodels', 'face_recognition', 'OpenCV'].sort((a, b) => content.skills.findIndex((s) => s.name === a) - content.skills.findIndex((s) => s.name === b)));
    expect(grouped[3]!.skills.map((s) => s.name)).toEqual(['Three.js', 'React Three Fiber']);
  });
});

describe('content validation', () => {
  it('accepts the shipped data, TODO placeholders included', () => {
    expect(validateContent(content)).toEqual([]);
    expect(countTodos(content)).toBeGreaterThan(0);
  });

  it('ships only the owner-approved profile facts (approved by him + published on aayush04.com.np)', () => {
    const approved = Object.entries(content.profile).filter(([, v]) => v !== TODO);
    expect(approved.map(([k]) => k).sort()).toEqual(
      ['approach', 'direction', 'email', 'github', 'headline', 'interests', 'linkedin', 'location', 'name', 'origin', 'resumePdf', 'summary'],
    );
  });

  it('speaks in first person', () => {
    expect(valueOf(content.profile.summary)).toMatch(/^Full-stack developer .* I build .* and I use AI agents/);
    expect(JSON.stringify(content)).not.toMatch(/Aayush( Thapa)? (is|has|built|builds|uses)\b/);
  });

  it('has the Prologue, five chapters and the Finale, in order', () => {
    expect(content.chapters.map((c) => c.label)).toEqual([
      'Prologue',
      'Chapter 01',
      'Chapter 02',
      'Chapter 03',
      'Chapter 04',
      'Chapter 05',
      'Finale',
    ]);
    const c = clone();
    c.chapters.pop();
    expect(validateContent(c).join()).toMatch(/chapters must be exactly/);
  });

  it('rejects a private repo with a url and never selects it', () => {
    const c = clone();
    c.projects[0]!.repo = ok({ visibility: 'private', url: 'https://github.com/x/y' });
    expect(validateContent(c).join()).toMatch(/private repo/);
    expect(repoUrl(c.projects[0]!)).toBeNull();

    c.projects[0]!.repo = ok({ visibility: 'private', links: [{ name: 'Repository', url: 'https://github.com/x/y' }] });
    expect(validateContent(c).join()).toMatch(/private repo/);
  });

  it('keeps every private project repository URL-free', () => {
    const privateProjects = content.projects.filter((project) => valueOf(project.repo)?.visibility === 'private');
    expect(privateProjects.length).toBeGreaterThan(0);
    expect(privateProjects.every((project) => repoUrl(project) === null)).toBe(true);
  });

  it('rejects a liveUrl on a todo-* entry', () => {
    const c = clone();
    c.projects[0]!.slug = 'todo-test';
    c.projects[0]!.liveUrl = ok('https://example.com');
    expect(validateContent(c).join()).toMatch(/placeholder must not carry a liveUrl/);
  });

  it('rejects unverified wrappers, unknown statuses, unsafe urls and missing evidence', () => {
    const a = clone() as unknown as { profile: { headline: unknown } };
    a.profile.headline = { value: 'x', verified: false };
    expect(validateContent(a)).not.toEqual([]);

    const b = clone() as unknown as { projects: { status: unknown }[] };
    b.projects[0]!.status = ok('Shipped');
    expect(validateContent(b)).not.toEqual([]);

    const c = clone();
    c.profile.linkedin = ok('javascript:alert(1)');
    expect(validateContent(c)).not.toEqual([]);

    const d = clone();
    d.skills = [{ name: 'x', evidence: 'Built with', projects: ['nope'], verified: true }];
    expect(validateContent(d).join()).toMatch(/evidence slug/);
  });

  it('reads TODO as no value', () => {
    expect(valueOf(TODO)).toBeNull();
    expect(valueOf(ok('a'))).toBe('a');
  });
});
