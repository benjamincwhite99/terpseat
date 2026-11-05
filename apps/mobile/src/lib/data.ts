import { useQuery } from '@tanstack/react-query';
import { localDate, type MenuRow } from '@terpseat/shared';
import { publicDb, SCHOOL, TIMEZONE } from './supabase';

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
