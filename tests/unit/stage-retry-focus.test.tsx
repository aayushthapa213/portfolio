// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { Interview } from '../../src/features/interview/Interview.tsx';

const stage = vi.hoisted(() => ({ fails: true }));
vi.mock('../../src/features/interview/stages/Stage.tsx', () => ({
  get default() {
    if (stage.fails) throw new Error('Failed to fetch dynamically imported module');
    return () => <p>loaded stage</p>;
  },
}));

afterEach(cleanup);

const fail = async () => {
  render(<Interview />);
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Skills' }));
  const retry = await screen.findByRole('button', { name: 'Try again' });
  retry.focus();
  return { user, retry };
};

it('a retry that fails again keeps the focus on the button, which now reloads', async () => {
  const { user, retry } = await fail();
  await user.keyboard('{Enter}');
  const reload = await screen.findByRole('button', { name: 'Reload the page' });
  expect(reload).toBe(retry);
  expect(document.activeElement).toBe(reload);
});

it('a retry that works moves the focus into the stage, not to the page body', async () => {
  const { user } = await fail();
  stage.fails = false;
  await user.keyboard('{Enter}');
  await screen.findByText('loaded stage');
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close Skills' })));
});
