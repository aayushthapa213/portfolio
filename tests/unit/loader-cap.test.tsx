// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { landingStore } from '../../src/features/landing/landingStore.ts';
import { Loader } from '../../src/features/landing/Loader.tsx';

beforeEach(() => {
  vi.useFakeTimers();
  sessionStorage.clear();
  landingStore.setState({ intro: 'running', kiriReady: false, kiriFailed: false });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('intro loader cap', () => {
  it('is gone by 2.9 s even if Kiri never reports ready and no frame or transition event ever arrives', () => {
    render(<Loader />);
    expect(screen.getByRole('status', { name: 'Loading' })).toBeTruthy();
    act(() => void vi.advanceTimersByTime(2300));
    expect(landingStore.getState().intro).toBe('running');
    act(() => void vi.advanceTimersByTime(300));
    act(() => void vi.advanceTimersByTime(400));
    expect(landingStore.getState().intro).toBe('done');
  });

  it('Esc skips it at once', () => {
    render(<Loader />);
    act(() => void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(landingStore.getState().intro).toBe('done');
  });
});
