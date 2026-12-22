// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readEvents } from '../../src/features/interview/client.ts';
import { Interview } from '../../src/features/interview/Interview.tsx';
import { contactInfo, milestones, skillGroups, stageProjects, TITLE, ROLE } from '../../src/features/interview/facts.ts';
import { setSuspended } from '../../src/features/interview/lifecycle.ts';
import { answerOffline, mockAsk } from '../../src/features/interview/offline.ts';

afterEach(() => {
  cleanup();
  setSuspended(false);
  vi.restoreAllMocks();
  sessionStorage.clear();
});

const text = (s: string) => new ReadableStream<Uint8Array>({ start: (c) => (c.enqueue(new TextEncoder().encode(s)), c.close()) });

describe('facts shown on the landing', () => {
  it('lists the four projects in the agreed order, with the verified name and no status or TODO', () => {
    const p = stageProjects();
    expect(p.map((x) => x.slug)).toEqual(['buildmypc', 'lamjung-drop', 'shopit-nepal', 'ird-coupon-checker']);
    expect(p[3]!.name).toBe('IRD Bill Coupon Checker');
    for (const x of p) {
      expect(x.stack.length).toBeLessThanOrEqual(5);
      expect(JSON.stringify(x)).not.toMatch(/TODO|Completed|Prototype|In progress/i);
    }
    expect(p[2]!.line).toContain('personal rebuild, not the official site');
    expect(JSON.stringify(p[1])).not.toMatch(/family/i);
  });

  it('says the title line and the open-to-work line, never "AI engineer" as a title', () => {
    expect(TITLE).toBe('Full-stack developer building AI-powered apps');
    expect(ROLE).toBe('Open to AI engineering and development roles');
    expect(TITLE).not.toMatch(/AI engineer/);
  });

  it('shows BCA as 2022 to now with no end date, skills with no percentages, and contact links', () => {
    const bca = milestones().find((m) => /BCA|Bachelor/i.test(m.title))!;
    expect(bca.years).toBe('2022 to now');
    expect(JSON.stringify(skillGroups())).not.toMatch(/%/);
    expect(contactInfo().email).toContain('@');
  });
});

describe('the offline brain and the stream reader', () => {
  it('answers honestly as an AI and never pretends it is private', async () => {
    expect(answerOffline('are you real?').text).toMatch(/AI/);
    const events = [];
    for await (const e of mockAsk({ persona: 'aayush', message: 'show me your projects', history: [], visit: 'v', via: 'text' })) events.push(e);
    expect(events.some((e) => e.t === 'show')).toBe(true);
    expect(events.at(-1)!.t).toBe('done');
  });

  it('parses server-sent events, including split chunks', async () => {
    const out = [];
    for await (const e of readEvents(text('data: {"t":"text","v":"Hi"}\n\ndata: {"t":"done","source":"answer","quota":{"spokenLeft":3,"voice":true}}\n\n'))) out.push(e);
    expect(out.map((e) => e.t)).toEqual(['text', 'done']);
  });
});

describe('the landing page', () => {
  it('shows the label, title, role, topic keys, text field and a quiet world link before anything loads', () => {
    render(<Interview />);
    expect(screen.getByText('AI version of Aayush')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe("Hi, I'm Aayush. Ask me anything.");
    for (const k of ['Projects', 'Skills', 'Journey', 'About me']) expect(screen.getByRole('button', { name: new RegExp(k) })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: /Type a question/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Explore my world' }).getAttribute('href')).toBe('#journey');
    expect(screen.getByText(/This is an AI\. Your browser's speech service/)).toBeTruthy();
  });

  it('opens the projects stage one at a time, from a topic key, and moves with Next', async () => {
    render(<Interview />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Projects/ }));
    expect(await screen.findByText('1 of 4')).toBeTruthy();
    expect(await screen.findByRole('heading', { name: 'BuildMyPC' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Next project' }));
    expect(await screen.findByText('2 of 4')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'All projects' }).getAttribute('href')).toBe('#projects');
  });

  it('typing a question never calls the AI speech endpoint', async () => {
    const f = vi.fn(async (url: RequestInfo | URL) => (String(url).includes('/api/') ? new Response('', { status: 503 }) : new Response('', { status: 404 })));
    vi.stubGlobal('fetch', f);
    render(<Interview />);
    const user = userEvent.setup();
    await user.type(screen.getByRole('textbox', { name: /Type a question/ }), 'tell me about your projects{Enter}');
    await act(async () => void (await new Promise((r) => setTimeout(r, 50))));
    expect(f.mock.calls.some(([u]) => String(u).includes('/api/tts'))).toBe(false);
    vi.unstubAllGlobals();
  });
});

describe('covering the landing', () => {
  it('runs no frame callback and has no live region while the world covers it', async () => {
    const raf = vi.spyOn(window, 'requestAnimationFrame');
    render(<Interview />);
    await act(async () => void (await new Promise((r) => setTimeout(r, 30))));
    act(() => setSuspended(true));
    raf.mockClear();
    await act(async () => void (await new Promise((r) => setTimeout(r, 80))));
    expect(raf).not.toHaveBeenCalled();
    expect(document.querySelector('.iv-sr[role="status"]')).toBeNull();
    expect(document.querySelector('[data-stage]')).toBeNull();
  });
});
