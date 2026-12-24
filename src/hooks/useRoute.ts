import { useMemo, useSyncExternalStore } from 'react';
import { isMissingPath, parseHash, subscribeHash, type Route } from '../utils/nav.ts';

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribeHash, () => (isMissingPath() ? null : location.hash), () => '');
  return useMemo(() => (hash === null ? { view: 'missing' } : parseHash(hash)), [hash]);
}
