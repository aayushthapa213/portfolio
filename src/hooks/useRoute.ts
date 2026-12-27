import { useMemo, useSyncExternalStore } from 'react';
import { currentAddress, routeAt, subscribeHash, type Route } from '../utils/nav.ts';

export function useRoute(): Route {
  const address = useSyncExternalStore(subscribeHash, currentAddress, () => import.meta.env.BASE_URL);
  return useMemo(() => routeAt(address), [address]);
}
