// Run with `npm run validate:content` (Node strips the types). Fails on schema or rule errors, not on TODOs.
import { content } from '../src/data/content.ts';
import { countTodos, validateContent } from '../src/data/schema.ts';

const errors = validateContent(content);
if (errors.length) {
  console.error(`validate-content: ${errors.length} problem(s)\n- ${errors.join('\n- ')}`);
  process.exit(1);
}
console.log(`validate-content: ok (${countTodos(content)} fields still TODO)`);
