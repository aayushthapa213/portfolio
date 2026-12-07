import { chapters } from './chapters.ts';
import { education, profile } from './profile.ts';
import { projects } from './projects.ts';
import { skills } from './skills.ts';
import type { Content } from './types.ts';

export const content: Content = { profile, education, skills, projects, chapters };
