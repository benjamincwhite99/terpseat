import { useState } from 'react';
import { SignInCard } from '../components/SignInCard';
import { FeedSkeleton } from '../components/Skeleton';
import {
  useAcceptChatTerms,
  useChatAction,
  useChatFeed,
  useFlagChat,
  useLikeChat,
  usePostChat,
  type ChatMessage,
  type Profile,
} from '../lib/data';
import { navigate } from '../lib/router';

const MAX = 280;

/** One anonymous campus feed. Posts show only the author's level. */
export function Social({ userId, profile }: { userId?: string; profile?: Profile }) {
  const joined = !!profile?.chat_terms_at;
  const feed = useChatFeed(!!userId && joined);
  const post = usePostChat();
  const [draft, setDraft] = useState('');
  const [notice, setNotice] = useState<string>();
  const isAdmin = !!profile?.is_admin;

  if (!userId) {
    return (
      <div className="pt-8">
        <h1 className="mb-4 text-[34px] font-bold tracking-tight">Social</h1>
        <SignInCard title="Sign in to join the chat" body="Talk about what's good at the dining halls. Posts are anonymous; only your level shows." />
      </div>
    );
  }

  // The chat stays hidden until the user agrees to the rules.
  if (!profile) {
    return (
      <div className="pt-2">
        <h1 className="mb-4 text-[34px] font-bold tracking-tight">Social</h1>
        <FeedSkeleton />
      </div>
    );
  }
  if (!joined) return <ChatRules userId={userId} />;

  const messages = feed.data?.pages.flat() ?? [];
  const text = draft.trim();
  const send = () => {
    if (!text || post.isPending) return;
    post.mutate(text, { onSuccess: () => setDraft('') });
  };

  return (
    <div className="pt-2">
      <header className="mb-4">
        <h1 className="text-[34px] font-bold tracking-tight">Social</h1>
        <p className="text-sm text-mute">Anonymous. Only your level is shown.</p>
      </header>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
        className="mb-5 rounded-2xl bg-card ring-1 ring-white/[0.06] p-3"
      >
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value.slice(0, MAX))}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
          rows={2}
          maxLength={MAX}
          placeholder="What's going on at the dining halls?"
          aria-label="Message"
          className="w-full resize-none bg-transparent text-base outline-none placeholder:text-mute"
        />
        <div className="mt-1 flex items-center justify-between gap-3">
          <span className={`text-xs ${draft.length > MAX - 20 ? 'text-gold' : 'text-mute'}`}>
            {draft.length}/{MAX}
          </span>
          {post.error && <span className="flex-1 truncate text-xs text-terp">{(post.error as Error).message}</span>}
          <button
            type="submit"
            disabled={!text || post.isPending}
            className="rounded-lg bg-terp px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-40"
          >
            Post
          </button>
        </div>
      </form>

      {notice && (
        <p role="status" className="mb-3 rounded-xl bg-gold/10 px-3 py-2 text-sm text-gold">
          {notice}
        </p>
      )}

      {feed.isLoading && <FeedSkeleton />}
      {feed.error && <p className="text-terp">Couldn't load the chat: {(feed.error as Error).message}</p>}
      {feed.data && messages.length === 0 && (
        <p className="rounded-2xl border border-dashed border-line p-5 text-center text-sm text-mute">
          No posts yet. Say what's good today!
        </p>
      )}

      <ul className="space-y-2">
        {messages.map((m) => (
          <Message key={m.id} m={m} isAdmin={isAdmin} onNotice={setNotice} />
        ))}
      </ul>

      {feed.hasNextPage && (
        <button
          onClick={() => feed.fetchNextPage()}
          disabled={feed.isFetchingNextPage}
          className="mt-4 w-full py-2 text-sm text-mute underline-offset-2 hover:underline"
        >
          {feed.isFetchingNextPage ? 'Loading…' : 'Older posts'}
        </button>
      )}
    </div>
  );
}

function Message({ m, isAdmin, onNotice }: { m: ChatMessage; isAdmin: boolean; onNotice: (s: string) => void }) {
  const action = useChatAction();
  const flag = useFlagChat();
  const like = useLikeChat();
  const [menu, setMenu] = useState(false);
  const act = (a: 'remove' | 'ban') => {
    setMenu(false);
    action.mutate({ id: m.id, action: a });
  };
  const flagIt = (a: 'report' | 'block') => {
    setMenu(false);
    flag.mutate(
      { id: m.id, action: a },
      {
        onSuccess: () =>
          onNotice(
            a === 'report'
              ? "Thanks — post reported. It's hidden for you, and we'll review it."
              : "Blocked. You won't see posts from this person anymore.",
          ),
        onError: (e) => onNotice(`Couldn't ${a} that post: ${(e as Error).message}`),
      },
    );
  };

  return (
    <li className={`rounded-2xl border p-3 ${m.mine ? 'border-terp/30 bg-terp/5' : 'border-line bg-card'}`}>
      <div className="mb-1 flex items-center gap-2 text-xs">
        <span className="rounded-full bg-gold/15 px-2 py-0.5 font-semibold text-gold">Lv {m.level}</span>
        {m.mine && <span className="text-mute">You</span>}
        <span className="text-mute">{ago(m.created_at)}</span>
        {/* Everyone can report or block others' posts; authors delete their own; admins moderate. */}
        <button
          onClick={() => setMenu((v) => !v)}
          aria-label="Post options"
          className="ml-auto px-1 text-base leading-none text-mute"
        >
          ⋯
        </button>
      </div>
      <p className="whitespace-pre-wrap break-words">{m.body}</p>
      <div className="mt-2 flex items-center gap-4 text-sm">
        <button
          onClick={() => like.mutate({ id: m.id, liked: !m.liked })}
          aria-pressed={m.liked}
          aria-label={m.liked ? 'Unlike' : 'Like'}
          className={`flex items-center gap-1 ${m.liked ? 'text-terp' : 'text-mute'}`}
        >
          <span aria-hidden>{m.liked ? '♥' : '♡'}</span>
          {m.likes > 0 && <span className="text-xs">{m.likes}</span>}
        </button>
        {menu && m.mine && (
          <button onClick={() => act('remove')} className="ml-auto text-terp">
            Delete
          </button>
        )}
        {menu && !m.mine && (
          <span className="ml-auto flex flex-wrap justify-end gap-x-4 gap-y-1">
            <button onClick={() => flagIt('report')} className="text-terp">
              Report
            </button>
            <button onClick={() => flagIt('block')} className="text-mute">
              Block author
            </button>
            {isAdmin && (
              <>
                <button onClick={() => act('remove')} className="text-terp">
                  Remove
                </button>
                <button onClick={() => act('ban')} className="text-mute">
                  Remove + ban
                </button>
              </>
            )}
          </span>
        )}
      </div>
    </li>
  );
}

const RULES = [
  { icon: '🍽️', text: 'Keep it about food and campus life.' },
  { icon: '🙈', text: 'No names, photos or personal info about anyone.' },
  { icon: '🚫', text: 'No harassment, hate, threats, sexual content or spam.' },
  { icon: '🛡️', text: 'Rule-breaking posts are removed, and repeat offenders lose posting.' },
  { icon: '🚩', text: 'Report any post or block its author from its ⋯ menu.' },
];

/** The whole Social tab until the user agrees to the rules (App Store guideline 1.2). */
function ChatRules({ userId }: { userId: string }) {
  const accept = useAcceptChatTerms(userId);
  const [checked, setChecked] = useState(false);
  return (
    <div className="pt-2">
      <h1 className="mb-4 text-[34px] font-bold tracking-tight">Social</h1>
      <section className="overflow-hidden rounded-2xl bg-card ring-1 ring-white/[0.06]">
        <div className="bg-gradient-to-br from-terp to-terp-dark px-5 py-6">
          <p className="text-3xl" aria-hidden>
            💬
          </p>
          <h2 className="mt-2 text-xl font-bold">Join the campus chat</h2>
          <p className="mt-1 text-sm text-white/85">
            One anonymous feed for what's good at the dining halls. Other students only see your level, never your name.
          </p>
        </div>
        <div className="p-5">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-mute">House rules</h3>
          <ul className="mt-3 space-y-3">
            {RULES.map((r) => (
              <li key={r.text} className="flex gap-3 text-sm">
                <span className="w-5 shrink-0 text-center" aria-hidden>
                  {r.icon}
                </span>
                <span>{r.text}</span>
              </li>
            ))}
          </ul>
          <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-xl border border-line p-3 text-sm">
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => setChecked(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-terp)]"
            />
            <span className="text-mute">
              I agree to the chat rules and the{' '}
              <button
                type="button"
                onClick={() => navigate('/terms')}
                className="text-white underline underline-offset-2"
              >
                Terms of Service
              </button>
              .
            </span>
          </label>
          {accept.error && <p className="mt-3 text-sm text-terp">{(accept.error as Error).message}</p>}
          <button
            onClick={() => accept.mutate()}
            disabled={!checked || accept.isPending}
            className="mt-4 w-full rounded-xl bg-terp py-3 font-semibold text-white transition-opacity disabled:opacity-40"
          >
            {accept.isPending ? 'Joining…' : 'Join the chat'}
          </button>
        </div>
      </section>
    </div>
  );
}

function ago(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
