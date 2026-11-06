import { describe, expect, it } from 'vitest';
import { formatDigest, type DigestDish } from '../src/digest';
import { dishEmoji as e } from '../src/emoji';

const dish = (name: string, likes: number, ...where: [string, ...string[]][]): DigestDish => ({
  name,
  likes,
  where: where.map(([hall, ...meals]) => ({ hall, meals })),
});

describe('formatDigest', () => {
  it('uses a singular title for one dish', () => {
    const m = formatDigest([dish('Orange Chicken', 3, ['the Y', 'lunch'])]);
    expect(m.title).toBe('A signature dish is on today’s menu');
    expect(m.body).toBe(`${e('Orange Chicken')} Lunch: Orange Chicken at the Y`);
    expect(m.url).toBe('/');
  });

  it('writes one line per meal, in meal order', () => {
    const m = formatDigest([
      dish('Wings', 1, ['South Campus', 'dinner']),
      dish('Pancakes', 5, ['the Y', 'breakfast']),
      dish('Burger', 2, ['the Y', 'lunch']),
    ]);
    expect(m.title).toBe('3 signature dishes on today’s menu');
    expect(m.body).toBe(
      [
        `${e('Pancakes')} Breakfast: Pancakes at the Y`,
        `${e('Burger')} Lunch: Burger at the Y`,
        `${e('Wings')} Dinner: Wings at South Campus`,
      ].join('\n'),
    );
  });

  it('names the most-liked favorite at the hall with the most favorites', () => {
    const m = formatDigest([
      dish('French Toast', 2, ['the Y', 'breakfast']),
      dish('Pancakes', 9, ['the Y', 'breakfast']),
      dish('Omelet', 20, ['251 North', 'breakfast']),
    ]);
    expect(m.body).toBe(`${e('Pancakes')} Breakfast: Pancakes at the Y`);
  });

  it('keeps the notification short no matter how many favorites match', () => {
    const many = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K'].map((n, i) =>
      i < 3 ? dish(n, i, ['the Y', 'lunch', 'dinner'], ['South Campus', 'dinner']) : dish(n, i, ['the Y', 'lunch', 'dinner']),
    );
    const m = formatDigest(many);
    expect(m.title).toBe('11 signature dishes on today’s menu');
    expect(m.body.split('\n')).toEqual([`${e('K')} Lunch: K at the Y`, `${e('J')} Dinner: J at the Y`]);
  });

  it('works without likes (old payloads)', () => {
    const m = formatDigest([{ name: 'Tacos', where: [{ hall: 'the Y', meals: ['dinner', 'lunch'] }] }]);
    expect(m.body).toBe(`${e('Tacos')} Lunch: Tacos at the Y\n${e('Tacos')} Dinner: Tacos at the Y`);
  });
});
