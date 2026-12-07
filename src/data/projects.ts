import { TODO, type Project } from './types.ts';

/** Placeholder entries until the project audit is approved. Slugs starting `todo-` may not carry a live link. */
const placeholder = (slug: string): Project => ({
  slug,
  name: TODO,
  status: TODO,
  summary: TODO,
  contribution: TODO,
  stack: TODO,
  media: TODO,
  repo: TODO,
  liveUrl: TODO,
  problem: TODO,
  implementation: TODO,
  architecture: TODO,
  decisions: TODO,
  tradeoffs: TODO,
  limitations: TODO,
  nextSteps: TODO,
});

export const projects: Project[] = [placeholder('todo-1'), placeholder('todo-2')];
