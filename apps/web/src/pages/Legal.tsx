import type { ReactNode } from 'react';

const CONTACT = 'benjamincwhite99@gmail.com';
const UPDATED = 'November 12, 2026';

function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <article className="space-y-4 pt-2 text-sm leading-relaxed text-zinc-300">
      <header>
        <h1 className="text-3xl font-bold text-white">{title}</h1>
        <p className="text-mute">Last updated {UPDATED}</p>
      </header>
      {children}
    </article>
  );
}

const H = ({ children }: { children: ReactNode }) => <h2 className="pt-2 text-base font-semibold text-white">{children}</h2>;

export function Privacy() {
  return (
    <Page title="Privacy Policy">
      <p>
        TerpsEat is an independent, student-run app that shows which University of Maryland dining hall is serving the
        dishes you like. It is not affiliated with or endorsed by the University of Maryland or UMD Dining Services.
      </p>
      <H>What we collect</H>
      <ul className="list-disc space-y-1 pl-5">
        <li>
          <b>From Google sign-in:</b> your name, email address and Google account ID. We do not receive your password
          or access any other Google data.
        </li>
        <li>
          <b>From Sign in with Apple:</b> an Apple account ID and the email address Apple shares with us (which may be a
          private relay address), plus your name if you choose to share it. When you delete your account we also ask
          Apple to revoke TerpsEat's access.
        </li>
        <li>
          <b>What you tell the app:</b> the dishes you like or pass on, dietary preferences, allergens you choose to hide,
          meal ratings, dining hall check-ins (which hall, meal and dishes), and notification settings.
        </li>
        <li>
          <b>Social posts:</b> messages you post in the Social tab. They're linked to your account so we can enforce
          rate limits and remove abuse, but other users only see the message, when it was posted and your level.
        </li>
        <li>
          <b>If you turn on notifications:</b> a push token for your browser or iPhone so we can send your morning
          digest. On iPhone it is delivered through Expo's push service and Apple Push Notification service.
        </li>
      </ul>
      <H>How we use it</H>
      <p>
        Only to run TerpsEat: recommending a dining hall, ranking menus, sending the notifications you asked for, and
        showing anonymous totals such as “120 Terps like Orange Chicken,” and your own stats page. Other users never see
        your individual likes, check-ins, name or email.
      </p>
      <H>What we don't do</H>
      <p>We don't sell or rent your data, show ads based on it, or share it with anyone except the providers below.</p>
      <H>Where it's stored</H>
      <p>
        Data is stored with Supabase (database and sign-in) and served through Cloudflare. iPhone notifications are sent
        through Expo and Apple. Menu information comes from UMD's public nutrition website. We don't use advertising or
        third-party analytics SDKs, and we don't track you across other apps or websites.
      </p>
      <H>Deleting your data</H>
      <p>
        Delete your account any time in Settings → Account → Delete account. That immediately erases your account and
        everything linked to it. You can also email{' '}
        <a className="text-terp underline" href={`mailto:${CONTACT}`}>{CONTACT}</a> from the address you signed in with
        and we'll do it for you within 30 days. You can remove individual
        favorites any time in Settings, undo a check-in on the Today tab, and delete your own Social posts.
      </p>
      <H>Changes</H>
      <p>If this policy changes in a meaningful way we'll update the date above and note it in the app.</p>
    </Page>
  );
}

export function Terms() {
  return (
    <Page title="Terms of Service">
      <p>By using TerpsEat you agree to these terms.</p>
      <H>The service</H>
      <p>
        TerpsEat is a free, student-run app. It is not affiliated with or endorsed by the University of Maryland or UMD
        Dining Services. Menus are copied automatically from UMD's public nutrition website and may be incomplete,
        late, or wrong. Dining halls change menus without notice.
      </p>
      <H>Allergens and diet info</H>
      <p>
        Allergen and diet labels come from UMD's data and our filters are a convenience only.{' '}
        <b>Never rely on TerpsEat for allergy safety</b> — always confirm with dining staff and posted labels.
      </p>
      <H>Your account</H>
      <p>
        Use the app for personal, non-commercial purposes. Don't abuse it (for example by automating swipes to
        manipulate popularity counts). We may suspend accounts that do.
      </p>
      <H>Social posts</H>
      <p>
        Posts are anonymous to other users, not to us. Don't post harassment, hate, threats, other people's personal
        information, sexual content, spam, or anything illegal. You must agree to these rules before posting. Anyone can
        report a post or block its author from the ⋯ menu. Reported posts are hidden for the reporter right away, posts
        that collect enough reports are hidden for everyone, and we review reports within 24 hours. We may remove any
        post and block an account from posting.
      </p>
      <H>Photos</H>
      <p>
        Dish photos are representative images from around the web, not photos of UMD's actual food. Photographers who
        want a photo removed can email us. See{' '}
        <a className="text-terp underline" href="/credits">
          photo credits
        </a>
        .
      </p>
      <H>No warranty</H>
      <p>
        TerpsEat is provided “as is” without warranties of any kind. To the extent allowed by law, we aren't liable for
        any damages arising from your use of the app.
      </p>
      <H>Contact</H>
      <p>
        Questions: <a className="text-terp underline" href={`mailto:${CONTACT}`}>{CONTACT}</a>
      </p>
    </Page>
  );
}

export function Support() {
  return (
    <Page title="Support">
      <p>
        TerpsEat is a free, student-run app for the University of Maryland dining halls. Questions, bug reports, a post
        that needs a look, or a photo you want removed: email us and a real person will reply, usually within a day.
      </p>
      <p>
        <a className="text-terp underline" href={`mailto:${CONTACT}`}>{CONTACT}</a>
      </p>
      <H>Common questions</H>
      <ul className="list-disc space-y-1 pl-5">
        <li>
          <b>The menu looks wrong.</b> Menus come from UMD's nutrition website, which dining halls sometimes change late.
          Always check the posted labels, especially for allergens.
        </li>
        <li>
          <b>I'm not getting my morning heads-up.</b> Turn it on in Settings, then ★ a dish. Only signature dishes trigger
          the heads-up.
        </li>
        <li>
          <b>How do I report or block someone in the chat?</b> Tap ⋯ on their post. Blocks can be undone in Settings.
        </li>
        <li>
          <b>How do I delete my account?</b> Settings → Account → Delete account. It erases everything immediately.
        </li>
      </ul>
      <p>
        See also the{' '}
        <a className="text-terp underline" href="/privacy">Privacy Policy</a> and{' '}
        <a className="text-terp underline" href="/terms">Terms of Service</a>.
      </p>
    </Page>
  );
}
