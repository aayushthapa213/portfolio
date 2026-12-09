// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HeroName } from '../../src/features/landing/HeroName.tsx';
import { observeSectionCues } from '../../src/features/landing/sectionCues.ts';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('hero name', () => {
  it('is one sharp h1 with no decorative copy where the effect is not allowed', () => {
    render(<HeroName />);
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1.textContent).toBe('Aayush Thapa');
    expect(document.querySelector('.hero-name-fx')).toBeNull();
  });
});

describe('section cues', () => {
  it('fires each cue once as its section comes into view', () => {
    let notify: IntersectionObserverCallback = () => {};
    const unobserved: Element[] = [];
    class FakeObserver {
      constructor(cb: IntersectionObserverCallback) {
        notify = cb;
      }
      observe() {}
      unobserve(el: Element) {
        unobserved.push(el);
      }
      disconnect() {}
    }
    vi.stubGlobal('IntersectionObserver', FakeObserver);
    document.body.innerHTML = '<section id="home-projects"></section><section id="home-contact"></section>';
    const cue = vi.fn();
    observeSectionCues(cue);
    const hit = (id: string) => notify([{ target: document.getElementById(id)!, isIntersecting: true } as unknown as IntersectionObserverEntry], {} as IntersectionObserver);
    hit('home-projects');
    hit('home-contact');
    expect(cue.mock.calls).toEqual([['projects'], ['contact']]);
    expect(unobserved).toHaveLength(2);
  });
});
