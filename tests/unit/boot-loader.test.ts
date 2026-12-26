import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const html = readFileSync('index.html', 'utf8').replace(/\r\n/g, '\n');

describe('the first paint', () => {
  it('has no inline script, so the Content-Security-Policy needs no script hash', () => {
    expect(html.match(/<script>/g) ?? []).toHaveLength(0);
    expect(readFileSync('public/_headers', 'utf8')).not.toMatch(/script-src[^\n]*sha256-/);
  });

  it('no longer holds a boot loader or the heavy hero preloads (they load when Explore my world is touched)', () => {
    expect(html).not.toContain('id="boot"');
    expect(html).not.toMatch(/rel="preload"[^>]*hero-/);
    expect(html).not.toMatch(/rel="preload"[^>]*Fraunces/i);
  });

  it('keeps the real content under #root and says the new title line', () => {
    expect(html).toContain('<h1>Aayush Thapa</h1>');
    expect(html).toContain('Full-stack developer building AI-powered apps');
    expect(html).not.toContain('final-semester');
    expect(html).not.toMatch(/AI engineer\b/i);
  });
});
