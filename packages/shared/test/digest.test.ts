import { describe, expect, it } from 'vitest';
import { formatDigest, type DigestDish } from '../src/digest';
import { dishEmoji as e } from '../src/emoji';

const dish = (name: string, ...where: [string, ...string[]][]): DigestDish => ({
  name,
  where: where.map(([hall, ...meals]) => ({ hall, meals })),
});

describe('formatDigest', () => {
  it('uses a singular title for one dish', () => {
    const m = formatDigest([dish('Orange Chicken', ['Y', 'lunch'])]);
    expect(m.title).toBe('A favorite is on today’s menu');
    expect(m.body).toBe(`${e('Orange Chicken')} Orange Chicken · Y lunch`);
    expect(m.url).toBe('/');
  });

  it('lists halls and meals in meal order', () => {
    const m = formatDigest([dish('Mac & Cheese', ['Y', 'dinner', 'lunch'], ['251 North', 'dinner'])]);
    expect(m.body).toBe(`${e('Mac & Cheese')} Mac & Cheese · Y lunch & dinner, 251 North dinner`);
  });

  it('orders dishes by earliest meal, then name', () => {
    const m = formatDigest([
      dish('Wings', ['South', 'dinner']),
      dish('Pancakes', ['Y', 'breakfast']),
      dish('Burger', ['Y', 'dinner']),
    ]);
    expect(m.title).toBe('3 favorites on today’s menu');
    expect(m.body.split('\n').map((l) => l.split(' · ')[0])).toEqual(['Pancakes', 'Burger', 'Wings'].map((n) => `${e(n)} ${n}`));
  });

  it('truncates to four lines with a "+N more" line', () => {
    const many = ['A', 'B', 'C', 'D', 'E', 'F'].map((n) => dish(n, ['Y', 'lunch']));
    const lines = formatDigest(many).body.split('\n');
    expect(lines).toHaveLength(4);
    expect(lines[3]).toBe('+3 more');
  });

  it('shows exactly four dishes without a "more" line', () => {
    const four = ['A', 'B', 'C', 'D'].map((n) => dish(n, ['Y', 'lunch']));
    expect(formatDigest(four).body.split('\n')).toHaveLength(4);
    expect(formatDigest(four).body).not.toContain('more');
  });
});
