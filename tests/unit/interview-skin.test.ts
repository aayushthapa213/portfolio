// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { onFrame } from '../../src/features/interview/frame.ts';
import { applySkin } from '../../src/features/interview/skin.ts';

afterEach(() => vi.restoreAllMocks());

describe('the background switch', () => {
  it('sets one attribute, and nothing for the default', () => {
    const root = document.createElement('div');
    applySkin('', root);
    applySkin('?bg=c&x=1', root);
    applySkin('?bg=z&tone=green', root);
    expect(root.attributes.length).toBe(0);
    applySkin('?bg=a', root);
    expect(root.dataset.bg).toBe('a');
    applySkin('?tone=slate', root);
    expect(root.dataset.tone).toBe('slate');
  });
});

describe('the shared frame loop', () => {
  it('runs one request for all listeners and stops with the last of them', () => {
    const ask = vi.spyOn(globalThis, 'requestAnimationFrame').mockReturnValue(7);
    const cancel = vi.spyOn(globalThis, 'cancelAnimationFrame').mockImplementation(() => {});
    const a = onFrame(() => {});
    const b = onFrame(() => {});
    expect(ask).toHaveBeenCalledTimes(1);
    a();
    expect(cancel).not.toHaveBeenCalled();
    b();
    expect(cancel).toHaveBeenCalledWith(7);
  });
});
