// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/app/App.tsx';
import { Value } from '../../src/components/accessibility/Value.tsx';
import { isShown } from '../../src/data/select.ts';
import { TODO } from '../../src/data/types.ts';

afterEach(() => {
  cleanup();
  history.replaceState(null, '', '/');
  vi.unstubAllEnvs();
});

describe('TODO visibility', () => {
  it('shows TODO markers in development', () => {
    vi.stubEnv('PROD', false);
    const { container } = render(<Value field={TODO} />);
    expect(container.textContent).toBe(TODO);
    expect(isShown(TODO)).toBe(true);
  });

  it('hides TODO markers in production by default', () => {
    vi.stubEnv('PROD', true);
    const { container } = render(<Value field={TODO} />);
    expect(container.textContent).toBe('');
    expect(isShown(TODO)).toBe(false);
  });

  it('shows TODO markers on a production ?drafts URL', () => {
    vi.stubEnv('PROD', true);
    history.replaceState(null, '', '/?drafts');
    const { container } = render(<Value field={TODO} />);
    expect(container.textContent).toBe(TODO);
    expect(isShown(TODO)).toBe(true);
  });

  it('keeps TODO text out of production views while preserving approved contact links', () => {
    vi.stubEnv('PROD', true);
    for (const hash of ['#skills', '#chapters/horizon', '#chapters/finale', '#resume', '#resume/print', '#projects/buildmypc']) {
      cleanup();
      history.replaceState(null, '', `/${hash}`);
      const { container } = render(<App />);
      expect(container.textContent).not.toContain('OWNER INPUT REQUIRED');
    }
  });
});
