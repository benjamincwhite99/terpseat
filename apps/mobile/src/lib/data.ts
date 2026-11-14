import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { localDate, typicalPercent, type MenuRow, type PhotoCredit, type SignatureSet, type SwipeMap } from '@terpseat/shared';
import { publicDb, SCHOOL, supabase, TIMEZONE } from './supabase';
import { xpMayHaveChanged } from './xp-events';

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
  notify_enabled: boolean;
  notify_hour: number;
}

export function useProfile(userId: string | undefined) {
  return useQuery({
    queryKey: ['profile', userId],
    enabled: !!userId,
    queryFn: async () =>
      unwrap(
        await supabase
          .from('profiles')
          .select('user_id, display_name, diet_prefs, hidden_allergens, hidden_halls, onboarded_at, chat_terms_at, is_admin, notify_enabled, notify_hour')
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

/**
 * The user's signature dishes (★), same keys as the swipes map: dish ids, and
 * `food:<food_id>` for starred search favorites. Only these trigger the morning digest.
 */
export function useSignatures(userId: string | undefined) {
  return useQuery({
    queryKey: ['signatures', userId],
    enabled: !!userId,
    queryFn: async (): Promise<SignatureSet> => {
      const [dishes, foods] = await Promise.all([
        supabase.from('dish_swipes').select('dish_id').eq('signature', true).limit(5000),
        supabase.from('food_favorites').select('food_id').eq('signature', true).limit(5000),
      ]);
      return new Set([
        ...(unwrap(dishes) as { dish_id: string }[]).map((r) => r.dish_id),
        ...(unwrap(foods) as { food_id: string }[]).map((r) => `food:${r.food_id}`),
      ]);
    },
  });
}

/** Optimistically add or remove one signature. */
function patchSignatures(qc: QueryClient, userId: string | undefined, key: string, on: boolean) {
  const prev = qc.getQueryData<SignatureSet>(['signatures', userId]);
  const next = new Set(prev ?? []);
  if (on) next.add(key);
  else next.delete(key);
  qc.setQueryData(['signatures', userId], next);
  return prev;
}

/**
 * Star or unstar a dish (or search favorite, key `food:<id>`). Starring also likes it.
 */
export function useSetSignature(userId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ key, on }: { key: string; on: boolean }) =>
      unwrap(
        key.startsWith('food:')
          ? await supabase
              .from('food_favorites')
              .upsert({ user_id: userId!, food_id: key.slice(5), signature: on }, { onConflict: 'user_id,food_id' })
          : await supabase
              .from('dish_swipes')
              .upsert({ user_id: userId!, dish_id: key, liked: true, signature: on }, { onConflict: 'user_id,dish_id' }),
      ),
    onMutate: async ({ key, on }) => {
      await Promise.all([
        qc.cancelQueries({ queryKey: ['swipes', userId] }),
        qc.cancelQueries({ queryKey: ['signatures', userId] }),
      ]);
      const { prev } = patchSwipes(qc, userId, key, true);
      return { prev, prevSig: patchSignatures(qc, userId, key, on) };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(['swipes', userId], ctx.prev);
      if (ctx?.prevSig) qc.setQueryData(['signatures', userId], ctx.prevSig);
    },
    onSuccess: xpMayHaveChanged,
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['favorites', userId] });
      qc.invalidateQueries({ queryKey: ['stats', userId] });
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
  /** Already one of the user's signature dishes. */
  signature?: boolean;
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
    /** `signature` undefined keeps the current star on a like; a dislike always clears it. */
    mutationFn: async ({ dishId, liked, signature }: { dishId: string; liked: boolean; signature?: boolean }) => {
      const sig = liked ? signature : false;
      return unwrap(
        await supabase
          .from('dish_swipes')
          .upsert(
            { user_id: userId!, dish_id: dishId, liked, ...(sig === undefined ? {} : { signature: sig }) },
            { onConflict: 'user_id,dish_id' },
          ),
      );
    },
    // Optimistic, so Today updates instantly.
    onMutate: async ({ dishId, liked, signature }) => {
      await qc.cancelQueries({ queryKey: ['swipes', userId] });
      const sig = liked ? signature : false;
      const prevSig = sig === undefined ? undefined : patchSignatures(qc, userId, dishId, sig);
      return { ...patchSwipes(qc, userId, dishId, liked), prevSig };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(['swipes', userId], ctx.prev);
      if (ctx?.prevSig) qc.setQueryData(['signatures', userId], ctx.prevSig);
    },
    onSuccess: xpMayHaveChanged,
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['stats', userId] });
      qc.invalidateQueries({ queryKey: ['favorites', userId] });
    },
  });
}

export function useUnswipe(userId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (dishId: string) =>
      unwrap(await supabase.from('dish_swipes').delete().eq('user_id', userId!).eq('dish_id', dishId)),
    onMutate: async (dishId) => {
      await qc.cancelQueries({ queryKey: ['swipes', userId] });
      patchSignatures(qc, userId, dishId, false);
      return patchSwipes(qc, userId, dishId, undefined);
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(['swipes', userId], ctx.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: ['favorites', userId] }),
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
    onSuccess: xpMayHaveChanged,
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

export const statsQuery = (userId: string | undefined) => ({
  queryKey: ['stats', userId],
  queryFn: async () => unwrap(await supabase.rpc('my_stats')) as Stats,
});

export function useStats(userId: string | undefined) {
  return useQuery({ ...statsQuery(userId), enabled: !!userId });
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

// ── Settings: halls, favorites, search (same as the web app) ─────────────────

export interface Hall {
  id: string;
  name: string;
  short_name: string;
}

export function useHalls() {
  return useQuery({
    queryKey: ['halls'],
    staleTime: Infinity,
    queryFn: async () =>
      unwrap(
        await publicDb.from('halls').select('id, name, short_name, schools!inner(slug)').eq('schools.slug', SCHOOL).order('name'),
      ) as unknown as Hall[],
  });
}

export interface Favorite {
  /** `dish_id`, or `food:<food_id>` for a search favorite (matches the swipes map). */
  key: string;
  name: string;
  signature: boolean;
}

/** The user's favorites (liked dishes and search favorites), signature dishes first, then newest first. */
export function useFavorites(userId: string | undefined) {
  return useQuery({
    queryKey: ['favorites', userId],
    enabled: !!userId,
    queryFn: async () => {
      const [dishes, foods] = await Promise.all([
        supabase.from('dish_swipes').select('dish_id, signature, updated_at, dishes(name)').eq('liked', true).limit(500),
        supabase.from('food_favorites').select('food_id, signature, created_at, foods(name)').limit(500),
      ]);
      type Row = { signature: boolean; dishes?: { name: string }; foods?: { name: string } };
      const d = unwrap(dishes) as unknown as (Row & { dish_id: string; updated_at: string })[];
      const f = unwrap(foods) as unknown as (Row & { food_id: string; created_at: string })[];
      return [
        ...d.map((r) => ({ key: r.dish_id, name: r.dishes!.name, signature: r.signature, at: r.updated_at })),
        ...f.map((r) => ({ key: `food:${r.food_id}`, name: r.foods!.name, signature: r.signature, at: r.created_at })),
      ]
        .sort((a, b) => Number(b.signature) - Number(a.signature) || b.at.localeCompare(a.at))
        .map(({ key, name, signature }): Favorite => ({ key, name, signature }));
    },
  });
}

/** Favorite (or un-favorite) a menu item that isn't one of the curated dishes. */
export function useFoodFavorite(userId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ foodId, on }: { foodId: string; on: boolean }) =>
      unwrap(
        on
          ? await supabase.from('food_favorites').upsert({ user_id: userId!, food_id: foodId }, { onConflict: 'user_id,food_id' })
          : await supabase.from('food_favorites').delete().eq('user_id', userId!).eq('food_id', foodId),
      ),
    onMutate: async ({ foodId, on }) => {
      await qc.cancelQueries({ queryKey: ['swipes', userId] });
      if (!on) patchSignatures(qc, userId, `food:${foodId}`, false);
      return patchSwipes(qc, userId, `food:${foodId}`, on ? true : undefined);
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(['swipes', userId], ctx.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: ['favorites', userId] }),
  });
}

/**
 * Un-favorite something shown on a menu, by its `groupKey`: deletes the dish swipe
 * (it goes back to unrated, so the deck can show it again) or the search favorite.
 * Either way its ★ goes too.
 */
export function useRemoveFavorite(userId: string | undefined) {
  const unswipe = useUnswipe(userId);
  const food = useFoodFavorite(userId);
  return (key: string) =>
    key.startsWith('food:') ? food.mutate({ foodId: key.slice(5), on: false }) : unswipe.mutate(key);
}

export interface SearchResult {
  dish_id: string | null;
  food_id: string | null;
  name: string;
  category: string;
  days_served: number;
  liked: boolean;
}

export function useSearchFoods(query: string) {
  const q = query.trim();
  return useQuery({
    queryKey: ['search-foods', q.toLowerCase()],
    enabled: q.length >= 2,
    staleTime: 5 * 60_000,
    placeholderData: (prev) => prev,
    queryFn: async () => unwrap(await supabase.rpc('search_foods', { p_school: SCHOOL, p_query: q })) as SearchResult[],
  });
}

export interface PhotoCreditRow {
  imageUrl: string;
  dish: string;
  credit: PhotoCredit | null;
}

/** Every photo the app shows, once each, with its attribution (CC BY/BY-SA require it). */
export function usePhotoCredits() {
  return useQuery({
    queryKey: ['photo-credits'],
    staleTime: 60 * 60_000,
    queryFn: async () => {
      const rows = unwrap(
        await publicDb
          .from('foods')
          .select('name, image_url, image_credit, dishes(name), schools!inner(slug)')
          .eq('schools.slug', SCHOOL)
          .not('image_url', 'is', null)
          .limit(1000),
      ) as unknown as { name: string; image_url: string; image_credit: PhotoCredit | null; dishes: { name: string } | null }[];
      const byUrl = new Map<string, PhotoCreditRow>();
      for (const r of rows) {
        if (!byUrl.has(r.image_url)) byUrl.set(r.image_url, { imageUrl: r.image_url, dish: r.dishes?.name ?? r.name, credit: r.image_credit });
      }
      return [...byUrl.values()].sort((a, b) => a.dish.localeCompare(b.dish));
    },
  });
}

// ── Admin (RPCs check is_admin server-side) ──────────────────────────────────

export interface CurateItem {
  food_id: string;
  name: string;
  category: string;
  featured: boolean;
  dish_id: string | null;
  dish_name: string | null;
  image_url: string | null;
  days_served: number;
  last_seen: string | null;
  likes: number;
}

export function useCurateList(enabled: boolean) {
  return useQuery({
    queryKey: ['curate-list'],
    enabled,
    queryFn: async () => unwrap(await supabase.rpc('admin_curate_list', { p_school: SCHOOL })) as CurateItem[],
  });
}

const invalidateDishData = (qc: QueryClient) => {
  qc.invalidateQueries({ queryKey: ['curate-list'] });
  qc.invalidateQueries({ queryKey: ['curated'] });
  qc.invalidateQueries({ queryKey: ['menu'] });
  qc.invalidateQueries({ queryKey: ['swipe-deck'] });
};

export function useSetFeatured() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ foodIds, featured }: { foodIds: string[]; featured: boolean }) =>
      unwrap(await supabase.rpc('set_food_featured', { p_food_ids: foodIds, p_value: featured })),
    // Optimistic so tapping through hundreds of dishes feels instant.
    onMutate: async ({ foodIds, featured }) => {
      const prev = qc.getQueryData<CurateItem[]>(['curate-list']);
      const ids = new Set(foodIds);
      qc.setQueryData(['curate-list'], prev?.map((f) => (ids.has(f.food_id) ? { ...f, featured } : f)));
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(['curate-list'], ctx.prev),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['curated'] });
      qc.invalidateQueries({ queryKey: ['menu'] });
      qc.invalidateQueries({ queryKey: ['swipe-deck'] });
    },
  });
}

/** Move a menu item into an existing dish, or into a brand-new dish by name. */
export function useSetFoodDish() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ foodId, dishId, newName }: { foodId: string; dishId?: string; newName?: string }) =>
      unwrap(
        await supabase.rpc('set_food_dish', { p_food_id: foodId, p_dish_id: dishId ?? null, p_new_name: newName ?? null }),
      ),
    onSettled: () => invalidateDishData(qc),
  });
}

export function useRenameDish() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ dishId, name }: { dishId: string; name: string }) =>
      unwrap(await supabase.rpc('rename_dish', { p_dish_id: dishId, p_name: name })),
    onSettled: () => invalidateDishData(qc),
  });
}

export interface ReviewItem {
  food_id: string;
  name: string;
  category_auto: string | null;
  first_seen: string | null;
  times_served: number;
  stations: string[];
}

export function useReviewQueue(enabled: boolean) {
  return useQuery({
    queryKey: ['review-queue'],
    enabled,
    queryFn: async () => unwrap(await supabase.rpc('admin_review_queue', { p_school: SCHOOL })) as ReviewItem[],
  });
}

export function useSetCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ foodId, category }: { foodId: string; category: string }) =>
      unwrap(await supabase.rpc('set_food_category', { p_food_id: foodId, p_category: category })),
    onMutate: async ({ foodId }) => {
      const prev = qc.getQueryData<ReviewItem[]>(['review-queue']);
      qc.setQueryData(['review-queue'], prev?.filter((r) => r.food_id !== foodId));
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(['review-queue'], ctx.prev),
  });
}

export interface ReportedPost {
  id: number;
  body: string;
  reports: number;
  hidden: boolean;
  created_at: string;
  last_report_at: string;
}

/** Admin: posts with reports, newest report first. */
export function useReportedChat(enabled: boolean) {
  return useQuery({
    queryKey: ['reported-chat'],
    enabled,
    queryFn: async () => unwrap(await supabase.rpc('reported_chat')) as ReportedPost[],
  });
}

/** Admin: keep a reported post up, remove it, or remove it and ban the author. */
export function useResolveReport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, action }: { id: number; action: 'keep' | 'remove' | 'ban' }) =>
      unwrap(
        action === 'keep'
          ? await supabase.rpc('dismiss_chat_reports', { p_id: id })
          : await supabase.rpc('remove_chat', { p_id: id, p_ban: action === 'ban' }),
      ),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['reported-chat'] });
      qc.invalidateQueries({ queryKey: ['chat'] });
    },
  });
}

// ── Dining hall busyness (from the UMD app, via the cron worker) ────────────

export interface HallBusy {
  /** UMD's typical % capacity for this hall right now (weekday/hour average, interpolated). */
  pct: number | null;
  /** UMD's live reading, only when under 30 minutes old. */
  live: { level: 1 | 2 | 3; label: string; window: string | null } | null;
}

const LIVE_MAX_AGE_MS = 30 * 60_000;

/** Weekday (0 = Sunday), hour and minute on campus. */
function campusClock(now: Date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TIMEZONE,
    weekday: 'short',
    hour: 'numeric',
    minute: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const dow = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
  return { dow, hour: Number(get('hour')), minute: Number(get('minute')) };
}

/** hall_id → busyness right now. Refreshes every 5 minutes while the app is open. */
export function useBusyness() {
  return useQuery({
    queryKey: ['busyness'],
    staleTime: 2 * 60_000,
    refetchInterval: 5 * 60_000,
    queryFn: async (): Promise<Map<string, HallBusy>> => {
      const now = new Date();
      const { dow, hour, minute } = campusClock(now);
      const [live, averages] = await Promise.all([
        publicDb.from('hall_busyness').select('hall_id, level, label, window_label, observed_at'),
        publicDb.from('hall_busy_averages').select('hall_id, hour, pct').eq('dow', dow),
      ]);
      const liveRows = unwrap(live) as {
        hall_id: string;
        level: 1 | 2 | 3;
        label: string;
        window_label: string | null;
        observed_at: string;
      }[];
      const avgRows = unwrap(averages) as { hall_id: string; hour: number; pct: number }[];

      const byHall = new Map<string, Map<number, number>>();
      for (const r of avgRows) {
        if (!byHall.has(r.hall_id)) byHall.set(r.hall_id, new Map());
        byHall.get(r.hall_id)!.set(r.hour, r.pct);
      }
      const out = new Map<string, HallBusy>();
      for (const id of new Set([...byHall.keys(), ...liveRows.map((r) => r.hall_id)])) {
        const hours = byHall.get(id);
        const l = liveRows.find((r) => r.hall_id === id);
        const fresh = l && now.getTime() - new Date(l.observed_at).getTime() < LIVE_MAX_AGE_MS;
        out.set(id, {
          pct: hours ? typicalPercent(hours, hour, minute) : null,
          live: fresh ? { level: l.level, label: l.label, window: l.window_label } : null,
        });
      }
      return out;
    },
  });
}
