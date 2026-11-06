import { useQuery } from '@tanstack/react-query';
import { localDate, type MenuRow, type SwipeMap } from '@terpseat/shared';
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
}

export function useProfile(userId: string | undefined) {
  return useQuery({
    queryKey: ['profile', userId],
    enabled: !!userId,
    queryFn: async () =>
      unwrap(
        await supabase
          .from('profiles')
          .select('user_id, display_name, diet_prefs, hidden_allergens, hidden_halls')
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
