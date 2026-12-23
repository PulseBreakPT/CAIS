import {useSyncExternalStore} from 'react';
const watch = (run: () => void) => { window.addEventListener('hashchange',run); return () => window.removeEventListener('hashchange',run); };
export const useHash = () => useSyncExternalStore(watch,() => location.hash.slice(1));
export const go = (hash: string) => { location.hash = hash; window.scrollTo(0,0); };
