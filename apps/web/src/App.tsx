import { lazy, Suspense, type ReactNode } from 'react';
import { useProfile } from './lib/data';
import { navigate, useRoute, type Route } from './lib/router';
import { useSession } from './lib/session';
import { Today } from './pages/Today';
import { Me } from './pages/Me';

// Loaded on first visit to keep the Today screen's JS small (Swipe pulls in the
// animation library; Admin and the text pages are rarely opened).
const Swipe = lazy(() => import('./pages/Swipe').then((m) => ({ default: m.Swipe })));
const Admin = lazy(() => import('./pages/Admin').then((m) => ({ default: m.Admin })));
const Credits = lazy(() => import('./pages/Credits').then((m) => ({ default: m.Credits })));
const Privacy = lazy(() => import('./pages/Legal').then((m) => ({ default: m.Privacy })));
const Terms = lazy(() => import('./pages/Legal').then((m) => ({ default: m.Terms })));

export function App() {
  const route = useRoute();
  const { session, loading } = useSession();
  const userId = session?.user.id;
  const profile = useProfile(userId);

  const tabs: { to: Route; label: string; icon: ReactNode }[] = [
    { to: '/', label: 'Today', icon: <TodayIcon /> },
    { to: '/swipe', label: 'Swipe', icon: <SwipeIcon /> },
    { to: '/me', label: 'Me', icon: <MeIcon /> },
  ];
  if (profile.data?.is_admin) tabs.push({ to: '/admin', label: 'Review', icon: <ReviewIcon /> });

  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col">
      <main className="flex-1 px-4 pb-24 pt-safe">
        <Suspense fallback={null}>
          {loading ? null : route === '/swipe' ? (
            <Swipe userId={userId} profile={profile.data} />
          ) : route === '/me' ? (
            <Me session={session} profile={profile.data} />
          ) : route === '/admin' ? (
            <Admin isAdmin={!!profile.data?.is_admin} />
          ) : route === '/privacy' ? (
            <Privacy />
          ) : route === '/credits' ? (
            <Credits />
          ) : route === '/terms' ? (
            <Terms />
          ) : (
            <Today userId={userId} profile={profile.data} />
          )}
        </Suspense>
      </main>

      <nav className="pb-safe fixed inset-x-0 bottom-0 border-t border-line bg-ink/95 backdrop-blur">
        <div className="mx-auto flex max-w-lg">
          {tabs.map((t) => (
            <button
              key={t.to}
              onClick={() => navigate(t.to)}
              className={`flex flex-1 flex-col items-center gap-0.5 pt-2 text-xs ${
                route === t.to ? 'text-terp' : 'text-mute'
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}

const Svg = ({ children }: { children: ReactNode }) => (
  <svg
    viewBox="0 0 24 24"
    className="h-6 w-6"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    {children}
  </svg>
);
const TodayIcon = () => (
  <Svg>
    <rect x="3" y="4" width="18" height="17" rx="2" />
    <path d="M3 9h18M8 2v4M16 2v4" />
  </Svg>
);
const SwipeIcon = () => (
  <Svg>
    <path d="M12 21s-7-4.35-7-10a4 4 0 0 1 7-2.65A4 4 0 0 1 19 11c0 5.65-7 10-7 10z" />
  </Svg>
);
const MeIcon = () => (
  <Svg>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21a8 8 0 0 1 16 0" />
  </Svg>
);
const ReviewIcon = () => (
  <Svg>
    <path d="M9 11l3 3 8-8" />
    <path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9" />
  </Svg>
);
