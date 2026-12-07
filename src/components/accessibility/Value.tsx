import { valueOf } from '../../data/select.ts';
import { TODO, type Approved } from '../../data/types.ts';

export const TodoMark = () => <span className="todo">{TODO}</span>;

/** Approved text, or the visible TODO marker. */
export function Value({ field }: { field: Approved<string> | Approved<string[]> }) {
  const value = valueOf<string | string[]>(field);
  if (value === null) return <TodoMark />;
  return <>{Array.isArray(value) ? value.join(', ') : value}</>;
}
