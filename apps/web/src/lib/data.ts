import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { localDate, type MenuRow, type PhotoCredit } from '@terpseat/shared';
import { SCHOOL, supabase, TIMEZONE } from './supabase';

export const todayISO = () => localDate(new Date(), TIMEZONE);

export interface Profile {
  user_id: string;
  display_name: string | null;
  diet_prefs: string[];
  hidden_allergens: string[];
  notify_enabled: boolean;
  notify_hour: number;
  onboarded_at: string | null;
  is_admin: boolean;
}

export interface DeckFood {
  food_id: string;
  name: string;
  category: string;
  allergens: string[];
  diet_tags: string[];
  days_served?: number;
  likes: number;
  image_url?: string | null;
  image_credit?: PhotoCredit | null;
  /** Where it's served today, e.g. "the Y · dinner" (daily deck only). */
  where?: string;
}

function unwrap<T>({ data, error }: { data: T | null; error: { message: string } | null }): T {
  if (error) throw new Error(error.message);
  return data as T;
}

export function useMenu(date: string) {
  return useQuery({
    queryKey: ['menu', date],
    queryFn: async () =>
      unwrap(await supabase.rpc('menu_for_day', { p_school: SCHOOL, p_date: date })) as MenuRow[],
    staleTime: 5 * 60_000,
  });
}

export function useProfile(userId: string | undefined) {
  return useQuery({
    queryKey: ['profile', userId],
    enabled: !!userId,
    queryFn: async () =>
      unwrap(
        await supabase
          .from('profiles')
          .select('user_id, display_name, diet_prefs, hidden_allergens, notify_enabled, notify_hour, onboarded_at, is_admin')
          .eq('user_id', userId!)
          .single(),
      ) as Profile,
  });
}

export function useUpdateProfile(userId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (patch: Partial<Omit<Profile, 'user_id' | 'is_admin'>>) =>
      unwrap(await supabase.from('profiles').update(patch).eq('user_id', userId!).select().single()),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['profile', userId] }),
  });
}

/** All of the user's swipes as food_id → liked. */
export function useSwipes(userId: string | undefined) {
  return useQuery({
    queryKey: ['swipes', userId],
    enabled: !!userId,
    queryFn: async () => {
      const rows = unwrap(await supabase.from('swipes').select('food_id, liked').limit(5000)) as {
        food_id: string;
        liked: boolean;
      }[];
      return new Map(rows.map((r) => [r.food_id, r.liked]));
    },
  });
}

export function useSwipe(userId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ foodId, liked }: { foodId: string; liked: boolean }) =>
      unwrap(
        await supabase
          .from('swipes')
          .upsert({ user_id: userId!, food_id: foodId, liked }, { onConflict: 'user_id,food_id' }),
      ),
    // Optimistic: the deck and Today screen update instantly.
    onMutate: async ({ foodId, liked }) => {
      await qc.cancelQueries({ queryKey: ['swipes', userId] });
      const prev = qc.getQueryData<Map<string, boolean>>(['swipes', userId]);
      const next = new Map(prev ?? []);
      next.set(foodId, liked);
      qc.setQueryData(['swipes', userId], next);
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(['swipes', userId], ctx.prev),
  });
}

export function useUnswipe(userId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (foodId: string) =>
      unwrap(await supabase.from('swipes').delete().eq('user_id', userId!).eq('food_id', foodId)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['swipes', userId] }),
  });
}

export function useOnboardingDeck(enabled: boolean) {
  return useQuery({
    queryKey: ['onboarding-deck'],
    enabled,
    staleTime: Infinity,
    queryFn: async () =>
      unwrap(await supabase.rpc('onboarding_deck', { p_school: SCHOOL, p_limit: 40 })) as DeckFood[],
  });
}

/** Names for the user's liked foods (profile page). */
export function useLikedFoods(userId: string | undefined) {
  return useQuery({
    queryKey: ['liked-foods', userId],
    enabled: !!userId,
    queryFn: async () =>
      unwrap(
        await supabase
          .from('swipes')
          .select('food_id, liked, foods(name, category)')
          .eq('liked', true)
          .order('updated_at', { ascending: false })
          .limit(500),
      ) as unknown as { food_id: string; foods: { name: string; category: string } }[],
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

/** True once the admin has featured at least one dish (allow-list is active). */
export function useCurated() {
  return useQuery({
    queryKey: ['curated'],
    staleTime: 10 * 60_000,
    queryFn: async () => unwrap(await supabase.rpc('school_is_curated', { p_school: SCHOOL })) as boolean,
  });
}

export interface CurateItem {
  food_id: string;
  name: string;
  category: string;
  featured: boolean;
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
      qc.invalidateQueries({ queryKey: ['onboarding-deck'] });
    },
  });
}

export function useSetPhoto() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ foodId, url, credit }: { foodId: string; url: string | null; credit: PhotoCredit | null }) =>
      unwrap(await supabase.rpc('set_food_photo', { p_food_id: foodId, p_url: url, p_credit: credit })),
    onMutate: async ({ foodId, url }) => {
      const prev = qc.getQueryData<CurateItem[]>(['curate-list']);
      qc.setQueryData(['curate-list'], prev?.map((f) => (f.food_id === foodId ? { ...f, image_url: url } : f)));
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(['curate-list'], ctx.prev),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['menu'] });
      qc.invalidateQueries({ queryKey: ['onboarding-deck'] });
    },
  });
}
