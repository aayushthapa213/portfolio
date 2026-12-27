// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { Interview } from '../../src/features/interview/Interview.tsx';

vi.mock('../../src/features/interview/stages/Stage.tsx', () => {
  throw new Error('Failed to fetch dynamically imported module');
});

it('a stage that will not load offers a retry, then a reload, inside the stage; Close still works', async () => {
  const reload = vi.fn();
  vi.stubGlobal('location', { ...window.location, hash: '', reload });
  render(<Interview />);
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Skills' }));
  const retry = await screen.findByRole('button', { name: 'Try again' });
  expect(retry.closest('.iv-stage')).toBeTruthy();
  expect(screen.getByRole('textbox', { name: /Type a question/ })).toBeTruthy();
  await user.click(retry);
  await user.click(await screen.findByRole('button', { name: 'Reload the page' }));
  expect(reload).toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Close Skills' }));
  expect(document.querySelector('.iv-stage')).toBeNull();
});
