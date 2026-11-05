import { signInWithGoogle } from '../lib/session';
import { navigate } from '../lib/router';

export function SignInCard({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-2xl bg-card ring-1 ring-white/[0.06] p-5">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mt-1 text-sm text-mute">{body}</p>
      <button
        onClick={() => signInWithGoogle()}
        className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-white py-3 font-medium text-black active:scale-[0.98]"
      >
        <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden>
          <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.8 6C12.3 13.6 17.7 9.5 24 9.5z" />
          <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z" />
          <path fill="#FBBC05" d="M10.5 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.2.8-4.7l-7.8-6C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.8-6z" />
          <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.8-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.7-4.1-13.5-9.8l-7.8 6C6.6 42.6 14.6 48 24 48z" />
        </svg>
        Continue with Google
      </button>
      <p className="mt-3 text-center text-xs text-mute">
        By continuing you agree to the{' '}
        <button className="underline" onClick={() => navigate('/terms')}>Terms</button> and{' '}
        <button className="underline" onClick={() => navigate('/privacy')}>Privacy Policy</button>.
      </p>
    </div>
  );
}
