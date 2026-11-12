import { lazy, Suspense, type ReactNode } from 'react';
import { useProfile } from './lib/data';
import { navigate, useRoute, type Route } from './lib/router';
import { useSession } from './lib/session';
import { Today } from './pages/Today';
import { Me } from './pages/Me';
import { XpToast } from './components/XpToast';
import { Bone, FeedSkeleton, StatsSkeleton, SwipeSkeleton, TodaySkeleton } from './components/Skeleton';

// Loaded on first visit to keep the Today screen's JS small (Swipe pulls in the
// animation library; Admin and the text pages are rarely opened).
const Swipe = lazy(() => import('./pages/Swipe').then((m) => ({ default: m.Swipe })));
const Social = lazy(() => import('./pages/Social').then((m) => ({ default: m.Social })));
const Stats = lazy(() => import('./pages/Stats').then((m) => ({ default: m.Stats })));
const Admin = lazy(() => import('./pages/Admin').then((m) => ({ default: m.Admin })));
const Credits = lazy(() => import('./pages/Credits').then((m) => ({ default: m.Credits })));
const Privacy = lazy(() => import('./pages/Legal').then((m) => ({ default: m.Privacy })));
const Terms = lazy(() => import('./pages/Legal').then((m) => ({ default: m.Terms })));
const Support = lazy(() => import('./pages/Legal').then((m) => ({ default: m.Support })));

/** Placeholder while sign-in or a page's code loads, shaped like that page. */
function RouteSkeleton({ route }: { route: Route }) {
  const title = (w: string) => <Bone className={`mb-5 mt-2 h-9 ${w}`} />;
  switch (route) {
    case '/':
      return (
        <>
          <Bone className="mb-2 h-4 w-32" />
          {title('w-40')}
          <TodaySkeleton />
        </>
      );
    case '/swipe':
      return (
        <>
          {title('w-48')}
          <SwipeSkeleton />
        </>
      );
    case '/social':
      return (
        <>
          {title('w-28')}
          <FeedSkeleton />
        </>
      );
    case '/stats':
      return <StatsSkeleton />;
    default:
      return null;
  }
}

export function App() {
  const route = useRoute();
  const { session, loading } = useSession();
  const userId = session?.user.id;
  const profile = useProfile(userId);

  const tabs: { to: Route; label: string; icon: ReactNode }[] = [
    { to: '/', label: 'Today', icon: <TodayIcon /> },
    { to: '/swipe', label: 'Swipe', icon: <SwipeIcon /> },
    { to: '/social', label: 'Social', icon: <SocialIcon /> },
    { to: '/stats', label: 'Stats', icon: <StatsIcon /> },
    { to: '/me', label: 'Settings', icon: <SettingsIcon /> },
  ];
  if (profile.data?.is_admin) tabs.push({ to: '/admin', label: 'Review', icon: <ReviewIcon /> });

  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col">
      <main className="flex-1 px-4 pb-24 pt-safe">
        <Suspense fallback={<RouteSkeleton route={route} />}>
          {loading ? <RouteSkeleton route={route} /> : route === '/swipe' ? (
            <Swipe userId={userId} profile={profile.data} />
          ) : route === '/social' ? (
            <Social userId={userId} profile={profile.data} />
          ) : route === '/stats' ? (
            <Stats userId={userId} />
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
          ) : route === '/support' ? (
            <Support />
          ) : (
            <Today userId={userId} profile={profile.data} />
          )}
        </Suspense>
      </main>

      <XpToast userId={userId} />

      <nav className="pb-safe fixed inset-x-0 bottom-0 border-t border-white/[0.06] bg-ink/80 backdrop-blur-xl backdrop-saturate-150">
        <div className="mx-auto flex max-w-lg">
          {tabs.map((t) => {
            const active = route === t.to;
            return (
              <button
                key={t.to}
                onClick={() => navigate(t.to)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex min-w-0 flex-1 flex-col items-center gap-1 pt-2.5 text-[10px] font-medium tracking-wide transition-colors ${
                  active ? 'text-terp' : 'text-white/45 active:text-white/70'
                }`}
              >
                {active && <span className="absolute top-0 h-0.5 w-6 rounded-full bg-terp" aria-hidden />}
                {t.icon}
                {t.label}
              </button>
            );
          })}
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
const SocialIcon = () => (
  <Svg>
    <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1.1-4.6A8 8 0 1 1 21 12z" />
  </Svg>
);
const StatsIcon = () => (
  <Svg>
    <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
  </Svg>
);
const SettingsIcon = () => (
  <Svg>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </Svg>
);
const ReviewIcon = () => (
  <Svg>
    <path d="M9 11l3 3 8-8" />
    <path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9" />
  </Svg>
);
