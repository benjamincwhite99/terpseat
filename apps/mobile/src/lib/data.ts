import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { localDate, type MenuRow, type PhotoCredit, type SwipeMap } from '@terpseat/shared';
import { publicDb, SCHOOL, supabase, TIMEZONE } from './supabase';

export const todayISO = () => localDate(new Date(), TIMEZONE);

function unwrap<T>({ data, error }: { data: T | null; error: { message: string } | null }): T {
  if (error) throw new Error(error.message);
  return data as T;
}

export function useMenu(date: string) {
  return useQuery({
    queryKey: ['menu', date],
    queryFn: async () => unwrap(await publicDb.rpc('menu_for_day', { p_school: SCHOOL, p_date: date })) as MenuRow[],
    staleTime: 5 * 60_000,
  });
}

/** Whether an admin has curated this school's dishes (changes which items are highlighted). */
export function useCurated() {
  return useQuery({
    queryKey: ['curated'],
    staleTime: 10 * 60_000,
    queryFn: async () => unwrap(await publicDb.rpc('school_is_curated', { p_school: SCHOOL })) as boolean,
  });
}

export interface DishRating {
  hall_id: string;
  meal: string;
  dish_id: string;
  ups: number;
  downs: number;
}

/** Everyone's thumbs up/down for one day, keyed by `hall|meal|dish`. */
export function useDishRatings(date: string) {
  return useQuery({
    queryKey: ['dish-ratings', date],
    staleTime: 60_000,
    queryFn: async () => {
      const rows = unwrap(await publicDb.rpc('dish_ratings_for_day', { p_date: date })) as DishRating[];
      return new Map(rows.map((r) => [`${r.hall_id}|${r.meal}|${r.dish_id}`, r]));
    },
  });
}

export interface Profile {
  user_id: string;
  display_name: string | null;
  diet_prefs: string[];
  hidden_allergens: string[];
  hidden_halls: string[];
  onboarded_at: string | null;
  chat_terms_at: string | null;
  is_admin: boolean;
}

export function useProfile(userId: string | undefined) {
  return useQuery({
    queryKey: ['profile', userId],
    enabled: !!userId,
    queryFn: async () =>
      unwrap(
        await supabase
          .from('profiles')
          .select('user_id, display_name, diet_prefs, hidden_allergens, hidden_halls, onboarded_at, chat_terms_at, is_admin')
          .eq('user_id', userId!)
          .single(),
      ) as Profile,
  });
}

/**
 * The user's swipes as dish_id → liked, plus search favorites as `food:<food_id>` → true
 * (the shared ranking code's `groupKey`). Same as the web app's useSwipes.
 */
export function useSwipes(userId: string | undefined) {
  return useQuery({
    queryKey: ['swipes', userId],
    enabled: !!userId,
    queryFn: async (): Promise<SwipeMap> => {
      const [swipes, faves] = await Promise.all([
        supabase.from('dish_swipes').select('dish_id, liked').limit(5000),
        supabase.from('food_favorites').select('food_id').limit(5000),
      ]);
      const rows = unwrap(swipes) as { dish_id: string; liked: boolean }[];
      const foods = unwrap(faves) as { food_id: string }[];
      return new Map<string, boolean>([
        ...rows.map((r) => [r.dish_id, r.liked] as const),
        ...foods.map((f) => [`food:${f.food_id}`, true] as const),
      ]);
    },
  });
}

/** Patch the signed-in user's profile (optimistic). */
export function useUpdateProfile(userId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (patch: Partial<Omit<Profile, 'user_id' | 'is_admin' | 'chat_terms_at'>>) =>
      unwrap(await supabase.from('profiles').update(patch).eq('user_id', userId!)),
    onMutate: async (patch) => {
      await qc.cancelQueries({ queryKey: ['profile', userId] });
      const prev = qc.getQueryData<Profile>(['profile', userId]);
      if (prev) qc.setQueryData(['profile', userId], { ...prev, ...patch });
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(['profile', userId], ctx.prev),
    onSettled: (_d, _e, patch) => {
      qc.invalidateQueries({ queryKey: ['profile', userId] });
      // The deck's representative version depends on diet and allergens.
      if (patch.diet_prefs || patch.hidden_allergens) qc.invalidateQueries({ queryKey: ['swipe-deck'] });
    },
  });
}

/** A swipe card: a curated dish, plus where it's served today and the user's current swipe. */
export interface DeckFood {
  dish_id: string;
  name: string;
  category: string;
  allergens: string[];
  diet_tags: string[];
  days_served?: number;
  likes: number;
  image_url?: string | null;
  image_credit?: PhotoCredit | null;
  /** Where it's served today, e.g. "the Y dinner". */
  where?: string;
  /** The user's current swipe, when the card is a re-rate. */
  previous?: boolean;
}

/** One row of the swipe_deck RPC: a curated dish plus the caller's swipe. */
export interface DeckDish extends DeckFood {
  my_liked: boolean | null;
  swiped_at: string | null;
}

/** Every dish served in the last 60 days, with the caller's current swipe (orderDeck orders them). */
export function useSwipeDeck(userId: string | undefined) {
  return useQuery({
    queryKey: ['swipe-deck', userId],
    enabled: !!userId,
    staleTime: Infinity,
    queryFn: async () => unwrap(await supabase.rpc('swipe_deck', { p_school: SCHOOL })) as DeckDish[],
  });
}

/** Optimistically set (or clear, with undefined) one entry of the swipes map. */
function patchSwipes(qc: QueryClient, userId: string | undefined, key: string, liked: boolean | undefined) {
  const prev = qc.getQueryData<SwipeMap>(['swipes', userId]);
  const next = new Map(prev ?? []);
  if (liked === undefined) next.delete(key);
  else next.set(key, liked);
  qc.setQueryData(['swipes', userId], next);
  return { prev };
}

export function useSwipe(userId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ dishId, liked }: { dishId: string; liked: boolean }) =>
      unwrap(
        await supabase
          .from('dish_swipes')
          .upsert({ user_id: userId!, dish_id: dishId, liked }, { onConflict: 'user_id,dish_id' }),
      ),
    // Optimistic, so Today updates instantly.
    onMutate: async ({ dishId, liked }) => {
      await qc.cancelQueries({ queryKey: ['swipes', userId] });
      return patchSwipes(qc, userId, dishId, liked);
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(['swipes', userId], ctx.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: ['stats', userId] }),
  });
}

export function useUnswipe(userId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (dishId: string) =>
      unwrap(await supabase.from('dish_swipes').delete().eq('user_id', userId!).eq('dish_id', dishId)),
    onMutate: async (dishId) => {
      await qc.cancelQueries({ queryKey: ['swipes', userId] });
      return patchSwipes(qc, userId, dishId, undefined);
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(['swipes', userId], ctx.prev),
  });
}

// ── Check-ins & stats (same as the web app) ──────────────────────────────────

export interface CheckIn {
  hall_id: string;
  meal: string;
  dish_ids: string[];
  /** The user's thumbs up/down for dishes in this check-in. */
  dish_ratings: { dish_id: string; liked: boolean }[];
}

/** The user's check-ins for one day (at most one per meal). */
export function useCheckIns(userId: string | undefined, date: string) {
  return useQuery({
    queryKey: ['checkins', userId, date],
    enabled: !!userId,
    queryFn: async () =>
      unwrap(
        await supabase.from('checkins').select('hall_id, meal, dish_ids, dish_ratings(dish_id, liked)').eq('date', date),
      ) as CheckIn[],
  });
}

export function useCheckIn(userId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ hallId, meal, dishIds }: { hallId: string; meal: string; dishIds: string[] }) =>
      unwrap(await supabase.rpc('check_in', { p_hall_id: hallId, p_meal: meal, p_dish_ids: dishIds })),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['checkins', userId] });
      qc.invalidateQueries({ queryKey: ['stats', userId] });
    },
  });
}

export function useUndoCheckIn(userId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ date, meal }: { date: string; meal: string }) =>
      unwrap(await supabase.from('checkins').delete().eq('user_id', userId!).eq('date', date).eq('meal', meal)),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['checkins', userId] });
      qc.invalidateQueries({ queryKey: ['stats', userId] });
    },
  });
}

/** Thumbs up/down for a dish from today's check-in; liked null clears it. */
export function useRateDish(userId: string | undefined, date: string) {
  const qc = useQueryClient();
  const key = ['checkins', userId, date];
  return useMutation({
    mutationFn: async ({ meal, dishId, liked }: { meal: string; dishId: string; liked: boolean | null }) =>
      unwrap(await supabase.rpc('rate_dish', { p_meal: meal, p_dish_id: dishId, p_liked: liked })),
    onMutate: async ({ meal, dishId, liked }) => {
      await qc.cancelQueries({ queryKey: key });
      qc.setQueryData<CheckIn[]>(key, (old) =>
        old?.map((c) =>
          c.meal !== meal
            ? c
            : {
                ...c,
                dish_ratings: [
                  ...c.dish_ratings.filter((r) => r.dish_id !== dishId),
                  ...(liked === null ? [] : [{ dish_id: dishId, liked }]),
                ],
              },
        ),
      );
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: key });
      qc.invalidateQueries({ queryKey: ['dish-ratings', date] });
    },
  });
}

export interface Stats {
  xp: number;
  visits: number;
  days: number;
  dishes_eaten: number;
  swipes: number;
  likes: number;
  by_meal: Record<string, number>;
  by_hall: { hall: string; visits: number }[];
  top_dishes: { name: string; times: number }[];
}

export function useStats(userId: string | undefined) {
  return useQuery({
    queryKey: ['stats', userId],
    enabled: !!userId,
    queryFn: async () => unwrap(await supabase.rpc('my_stats')) as Stats,
  });
}

// ── Anonymous chat (same RPCs as the web app) ────────────────────────────────

export interface ChatMessage {
  id: number;
  body: string;
  level: number;
  created_at: string;
  mine: boolean;
  likes: number;
  liked: boolean;
}

type ChatPages = { pages: ChatMessage[][]; pageParams: unknown[] };
const CHAT_PAGE = 50;

/** Newest first. Polls every 15s while the tab is mounted. */
export function useChatFeed(enabled: boolean) {
  return useInfiniteQuery({
    queryKey: ['chat'],
    enabled,
    initialPageParam: null as number | null,
    queryFn: async ({ pageParam }) =>
      unwrap(await supabase.rpc('chat_feed', { p_before: pageParam, p_limit: CHAT_PAGE })) as ChatMessage[],
    getNextPageParam: (last) => (last.length < CHAT_PAGE ? undefined : last.at(-1)!.id),
    refetchInterval: 15_000,
  });
}

export function usePostChat() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: string) => unwrap(await supabase.rpc('post_chat', { p_body: body })) as number,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['chat'] }),
  });
}

const dropPost = (qc: QueryClient, id: number) => {
  const prev = qc.getQueryData<ChatPages>(['chat']);
  if (prev) qc.setQueryData<ChatPages>(['chat'], { ...prev, pages: prev.pages.map((p) => p.filter((m) => m.id !== id)) });
  return { prev };
};

/** Remove a post: your own, or (admins) any, optionally banning the author. */
export function useChatAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, action }: { id: number; action: 'remove' | 'ban' }) =>
      unwrap(await supabase.rpc('remove_chat', { p_id: id, p_ban: action === 'ban' })),
    onMutate: ({ id }) => dropPost(qc, id),
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(['chat'], ctx.prev),
  });
}

export function useAcceptChatTerms(userId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => unwrap(await supabase.rpc('accept_chat_terms')) as string,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['profile', userId] }),
  });
}

/** Report a post (hidden for you now; three reports hide it for everyone) or block its author. */
export function useFlagChat() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, action }: { id: number; action: 'report' | 'block' }) =>
      unwrap(await supabase.rpc(action === 'report' ? 'report_chat' : 'block_chat_author', { p_id: id })),
    // Blocking hides the author's other posts too; the refetch takes care of those.
    onMutate: ({ id }) => dropPost(qc, id),
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(['chat'], ctx.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: ['chat'] }),
  });
}

export function useUnblockAll() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => unwrap(await supabase.rpc('unblock_all_chat')) as number,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['chat'] }),
  });
}

/** Optimistic like/unlike on a chat post. */
export function useLikeChat() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, liked }: { id: number; liked: boolean }) =>
      unwrap(await supabase.rpc('like_chat', { p_id: id, p_liked: liked })) as boolean,
    onMutate: async ({ id, liked }) => {
      await qc.cancelQueries({ queryKey: ['chat'] });
      const prev = qc.getQueryData<ChatPages>(['chat']);
      if (prev) {
        qc.setQueryData<ChatPages>(['chat'], {
          ...prev,
          pages: prev.pages.map((p) =>
            p.map((m) => (m.id === id && m.liked !== liked ? { ...m, liked, likes: m.likes + (liked ? 1 : -1) } : m)),
          ),
        });
      }
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(['chat'], ctx.prev),
  });
}
