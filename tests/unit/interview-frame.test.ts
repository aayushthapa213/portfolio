// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { onFrame } from '../../src/features/interview/frame.ts';

afterEach(() => vi.restoreAllMocks());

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
