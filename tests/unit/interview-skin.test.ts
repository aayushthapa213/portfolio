// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { onFrame } from '../../src/features/interview/frame.ts';
import { applySkin } from '../../src/features/interview/skin.ts';

afterEach(() => vi.restoreAllMocks());

describe('the comparison switches', () => {
  it('sets one attribute each, and nothing for the shipped pair and palette', () => {
    const root = document.createElement('div');
    applySkin('', root);
    applySkin('?font=a&palette=p1&x=1', root);
    expect(root.attributes.length).toBe(0);
    applySkin('?font=c&palette=p3', root);
    expect([root.dataset.font, root.dataset.palette]).toEqual(['c', 'p3']);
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
