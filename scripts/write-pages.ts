// The last step of `npm run build`: writes dist/projects/<slug>/index.html for every project (see pages.ts).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { projectPath } from '../src/data/caseStudy.ts';
import { content } from '../src/data/content.ts';
import { projectPage } from './pages.ts';

const base = process.env.VITE_BASE ?? '/';
// Vite leaves the addresses of plain links alone, so the home page's links to the case studies get the base here.
const index = readFileSync('dist/index.html', 'utf8').replaceAll('href="/projects/', `href="${base}projects/`);
writeFileSync('dist/index.html', index);
for (const project of content.projects) {
  const dir = `dist/${projectPath(project.slug)}`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}index.html`, projectPage(index, project, base));
}
console.log(`${content.projects.length} project pages written to dist/projects/`);
