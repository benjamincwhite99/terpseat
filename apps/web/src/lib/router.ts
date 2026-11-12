import { useEffect, useState } from 'react';

/** Tiny pathname router: the app has a handful of screens, so no router dependency. */
export type Route = '/' | '/swipe' | '/social' | '/stats' | '/me' | '/admin' | '/privacy' | '/terms' | '/credits' | '/support';
const ROUTES: Route[] = ['/', '/swipe', '/social', '/stats', '/me', '/admin', '/privacy', '/terms', '/credits', '/support'];

const current = (): Route => {
  const p = window.location.pathname.replace(/\/+$/, '') || '/';
  return (ROUTES as string[]).includes(p) ? (p as Route) : '/';
};

export function navigate(to: Route) {
  if (to === current()) return;
  window.history.pushState(null, '', to);
  window.dispatchEvent(new PopStateEvent('popstate'));
  window.scrollTo(0, 0);
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(current);
  useEffect(() => {
    const on = () => setRoute(current());
    window.addEventListener('popstate', on);
    return () => window.removeEventListener('popstate', on);
  }, []);
  return route;
}
