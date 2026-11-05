import { useState } from 'react';
import { SignInCard } from '../components/SignInCard';
import { useChatAction, useChatFeed, useLikeChat, usePostChat, type ChatMessage } from '../lib/data';

const MAX = 280;

/** One anonymous campus feed. Posts show only the author's level. */
export function Social({ userId, isAdmin }: { userId?: string; isAdmin: boolean }) {
  const feed = useChatFeed(!!userId);
  const post = usePostChat();
  const [draft, setDraft] = useState('');

  if (!userId) {
    return (
      <div className="pt-8">
        <h1 className="mb-4 text-3xl font-bold">Social</h1>
        <SignInCard title="Sign in to join the chat" body="Talk about what's good at the dining halls. Posts are anonymous; only your level shows." />
      </div>
    );
  }

  const messages = feed.data?.pages.flat() ?? [];
  const text = draft.trim();
  const send = () => {
    if (!text || post.isPending) return;
    post.mutate(text, { onSuccess: () => setDraft('') });
  };

  return (
    <div className="pt-2">
      <header className="mb-4">
        <h1 className="text-3xl font-bold">Social</h1>
        <p className="text-sm text-mute">Anonymous. Only your level is shown.</p>
      </header>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
        className="mb-5 rounded-2xl border border-line bg-card p-3"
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

      {feed.isLoading && <p className="text-mute">Loading…</p>}
      {feed.error && <p className="text-terp">Couldn't load the chat: {(feed.error as Error).message}</p>}
      {feed.data && messages.length === 0 && (
        <p className="rounded-2xl border border-dashed border-line p-5 text-center text-sm text-mute">
          No posts yet. Say what's good today!
        </p>
      )}

      <ul className="space-y-2">
        {messages.map((m) => (
          <Message key={m.id} m={m} isAdmin={isAdmin} />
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

      <p className="pb-2 pt-6 text-center text-xs text-mute">
        Be decent. No names, no harassment. Posts that break the rules get removed.
      </p>
    </div>
  );
}

function Message({ m, isAdmin }: { m: ChatMessage; isAdmin: boolean }) {
  const action = useChatAction();
  const like = useLikeChat();
  const [menu, setMenu] = useState(false);
  const act = (a: 'remove' | 'ban') => {
    setMenu(false);
    action.mutate({ id: m.id, action: a });
  };
  // Authors can delete their own posts; only admins moderate others'.
  const hasMenu = m.mine || isAdmin;

  return (
    <li className={`rounded-2xl border p-3 ${m.mine ? 'border-terp/30 bg-terp/5' : 'border-line bg-card'}`}>
      <div className="mb-1 flex items-center gap-2 text-xs">
        <span className="rounded-full bg-gold/15 px-2 py-0.5 font-semibold text-gold">Lv {m.level}</span>
        {m.mine && <span className="text-mute">You</span>}
        <span className="text-mute">{ago(m.created_at)}</span>
        {hasMenu && (
          <button
            onClick={() => setMenu((v) => !v)}
            aria-label="Post options"
            className="ml-auto px-1 text-base leading-none text-mute"
          >
            ⋯
          </button>
        )}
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
        {menu && isAdmin && !m.mine && (
          <span className="ml-auto flex gap-4">
            <button onClick={() => act('remove')} className="text-terp">
              Remove
            </button>
            <button onClick={() => act('ban')} className="text-mute">
              Remove + ban author
            </button>
          </span>
        )}
      </div>
    </li>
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
