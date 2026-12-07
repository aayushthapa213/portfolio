import { useMemo, useSyncExternalStore } from 'react';
import { parseHash, subscribeHash, type Route } from '../utils/nav.ts';

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribeHash, () => location.hash, () => '');
  return useMemo(() => parseHash(hash), [hash]);
}
