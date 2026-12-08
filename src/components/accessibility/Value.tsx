import { isShown, valueOf } from '../../data/select.ts';
import { TODO, type Approved } from '../../data/types.ts';

export const TodoMark = () => (isShown(TODO) ? <span className="todo">{TODO}</span> : null);

/** Approved text, or the visible TODO marker. */
export function Value({ field }: { field: Approved<string> | Approved<string[]> }) {
  if (!isShown(field)) return null;
  const value = valueOf<string | string[]>(field);
  if (value === null) return <TodoMark />;
  return <>{Array.isArray(value) ? value.join(', ') : value}</>;
}
