import { content } from '../src/data/content.ts';
import { TODO } from '../src/data/types.ts';

const paths: string[] = [];

function visit(value: unknown, path: string): void {
  if (value === TODO) {
    paths.push(path);
  } else if (Array.isArray(value)) {
    value.forEach((item, index) => visit(item, `${path}[${index}]`));
  } else if (value && typeof value === 'object') {
    Object.entries(value).forEach(([key, item]) => visit(item, path ? `${path}.${key}` : key));
  }
}

visit(content, '');
console.log(`Remaining TODO fields: ${paths.length}`);
for (const path of paths) console.log(`${path}: ${TODO}`);
