// @vitest-environment jsdom
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import note from '../../scripts/resume-pdf.json';
import { printedLines, printRules } from '../../src/features/resume/printed.ts';
import { content } from '../../src/data/content.ts';
import { valueOf } from '../../src/data/select.ts';
import { Resume } from '../../src/features/resume/Resume.tsx';

beforeEach(() => vi.stubEnv('PROD', true)); // as visitors see it: no TODO marks
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});
const sha = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');
const REBUILD = 'the résumé PDF is out of date: run npm run resume:pdf and commit the PDF with scripts/resume-pdf.json';
const path = valueOf(content.profile.resumePdf);

describe('the résumé PDF', () => {
  it('was made from the résumé the page shows now', () => {
    render(<Resume />);
    expect(sha(JSON.stringify(printedLines(document.querySelector('.cv')!))), REBUILD).toBe(note.made_from);
    expect(sha(printRules(readFileSync('src/styles/global.css', 'utf8'))), REBUILD).toBe(note.print_rules);
  });

  it('is the file that script wrote: two pages, titled, with every link of the page', () => {
    const file = readFileSync(`public${path}`);
    expect(sha(file), REBUILD).toBe(note.pdf);
    const pdf = file.toString('latin1');
    expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(2);
    expect(pdf).toMatch(/\/Title\s*[(<]/);
    render(<Resume />);
    const links = [...document.querySelectorAll('.cv a:not(.no-print a)')].map((a) => a.getAttribute('href')!);
    expect(links.length).toBeGreaterThan(8);
    for (const href of links) expect(pdf).toContain(`(${new URL(href).href})`);
  });

  it('offers a narrow screen a place to break a long address, so no word is cut', () => {
    render(<Resume />);
    const repo = [...document.querySelectorAll('.cv a')].find((a) => a.textContent!.includes('Sentiment_Analysis'))!;
    // one wrapper: the link is a flex box, where loose pieces of text would sit side by side
    expect(repo.children).toHaveLength(1);
    const pieces = [...repo.firstElementChild!.childNodes].filter((n) => n.nodeName !== 'WBR').map((n) => n.textContent);
    expect(pieces).toEqual(['github.com/', 'aayushthapa213/', 'Sentiment_', 'Analysis']);
  });

  it('downloads from the button beside Print, which the printed page leaves out', () => {
    render(<Resume />);
    const button = screen.getByRole('link', { name: 'Download résumé (PDF)' });
    expect(button.getAttribute('href')).toBe('/Aayush-Thapa-Resume.pdf');
    expect(button.hasAttribute('download')).toBe(true);
    expect(button.closest('.no-print')!.contains(screen.getByRole('button', { name: 'Print or save as PDF' }))).toBe(true);
  });
});
