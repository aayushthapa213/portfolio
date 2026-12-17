import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const html = readFileSync('index.html', 'utf8').replace(/\r\n/g, '\n');

describe('the inline loader', () => {
  it('is allowed by the deployed Content-Security-Policy: its hash is in _headers', () => {
    const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]!);
    expect(inline).toHaveLength(1);
    const hash = createHash('sha256').update(inline[0]!).digest('base64');
    expect(readFileSync('public/_headers', 'utf8')).toContain(`'sha256-${hash}'`);
  });

  it('adds less than 40 KB before the hero', () => {
    const parts = [/<style>[\s\S]*?<\/style>/, /<script>[\s\S]*?<\/script>/, /<div id="boot"[\s\S]*?<\/i>\s*<\/div>/].map((re) => html.match(re)![0]);
    expect(Buffer.byteLength(parts.join(''))).toBeLessThan(40_000);
  });

  it('only shows with JavaScript, over the real content', () => {
    expect(html).toContain('#boot { display: none; }');
    expect(html).toContain('<h1>Aayush Thapa</h1>');
  });
});
