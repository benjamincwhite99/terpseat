import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { busyLevel, parseAverages, parseAveragesForm, parseLiveBusy, typicalPercent, averagesUrl } from '../src/busy';

// Saved from app.umd.edu on Friday 2026-11-13 around 6:30 PM.
const fixture = (name: string) => readFileSync(join(__dirname, 'fixtures', name), 'utf8');

describe('UMD busyness', () => {
  it('reads the live level and time window for every hall', () => {
    expect(parseLiveBusy(fixture('umd-busy-live.html'))).toEqual([
      { sourceId: '51', level: 2, label: 'Moderately Busy', window: '6:05 PM to 6:30 PM' },
      { sourceId: '16', level: 2, label: 'Moderately Busy', window: '6:05 PM to 6:30 PM' },
      { sourceId: '19', level: 2, label: 'Moderately Busy', window: '6:05 PM to 6:30 PM' },
    ]);
  });

  it('maps UMD wording to levels', () => {
    expect(busyLevel('Less Busy')).toBe(1);
    expect(busyLevel('Moderately Busy')).toBe(2);
    expect(busyLevel('Extremely Busy')).toBe(3);
    expect(busyLevel('Closed')).toBeNull();
  });

  it('finds the averages form tokens', () => {
    const form = parseAveragesForm(fixture('umd-busy-live.html')) ?? parseAveragesForm(fixture('umd-busy-averages-y-monday.html'));
    expect(form?._xmodFormId).toMatch(/^[0-9a-f]{32}$/);
    expect(averagesUrl(form!, 3, 'Monday')).toContain('diningHallId=3&dayOfWeek=Monday');
  });

  it('reads hourly averages and rejects the wrong hall or day', () => {
    const html = fixture('umd-busy-averages-y-monday.html');
    const rows = parseAverages(html, 'Yahentamitsi', 'Monday')!;
    expect(rows).toHaveLength(18);
    expect(rows[0]).toEqual([6, 0]);
    expect(new Map(rows).get(12)).toBe(93);
    expect(parseAverages(html, 'South Campus', 'Monday')).toBeNull();
    expect(parseAverages(html, 'Yahentamitsi', 'Friday')).toBeNull();
  });

  it('interpolates between hours', () => {
    const byHour = new Map([
      [17, 67],
      [18, 88],
    ]);
    expect(typicalPercent(byHour, 17, 30)).toBe(78);
    expect(typicalPercent(byHour, 18, 0)).toBe(88);
    expect(typicalPercent(byHour, 3, 0)).toBeNull();
  });
});
