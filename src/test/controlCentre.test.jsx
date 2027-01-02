import { describe, expect, it } from 'vitest';
import { buckets } from '../components/admin/DayChart';
import { periods } from '../components/ridemate/RideDriverShares';
import { driverTotals } from '../services/ridePaymentService';
import { csvCell, toCsv } from '../utils/csv';

describe('files for Excel', () => {
  it('quotes text and never lets a name run as a formula', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
    for (const bad of ['+cmd', '@sum', '-2+3']) expect(csvCell(bad)).toBe(`"'${bad}"`);
    expect([csvCell('-12.50'), csvCell(0), csvCell(null)]).toEqual(['"-12.50"', '"0"', '""']);
    expect(toCsv([['a', 'b'], [1, 'x,y']])).toBe('"a","b"\n"1","x,y"');
  });
});

describe('columns of the chart', () => {
  const days = [{ day: '2027-01-01', gross: 100, payments: 1 }, { day: '2027-01-09', gross: 300, payments: 2 }];
  it('shows every day of a short period, and weeks or months of a long one, without losing money', () => {
    for (const [to, mode, n] of [['2027-01-10', 'day', 10], ['2027-03-31', 'week', 13], ['2027-12-31', 'month', 12]]) {
      const b = buckets(days, '2027-01-01', to);
      expect([b.mode, b.rows.length, b.rows.reduce((s, r) => s + r.gross, 0)]).toEqual([mode, n, 400]);
    }
  });
});

describe('fuel shares of a driver', () => {
  const row = (departure_at, state, over) => ({ ride_reference: departure_at, departure_at, state, share_paise: 10000, payout_paise: state === 'payout_done' ? 10000 : null, ...over });
  // Thursday 14 January 2027. The first ride is on Monday 00:30 in India, which is still Sunday in UTC.
  const rows = [row('2027-01-10T19:00:00Z', 'payout_done'), row('2027-01-10T05:00:00Z', 'payout_due'), row('2026-12-20T05:00:00Z', 'refunded'), row('2027-01-12T05:00:00Z', 'unpaid')];
  it('adds up by week and by month in India time', () => {
    expect(periods(rows, 'week', '2027-01-14').map((p) => [p.from, p.rides, p.share, p.sent])).toEqual([['2027-01-11', 2, 20000, 10000], ['2027-01-04', 1, 10000, 0], ['2026-12-28', 0, 0, 0], ['2026-12-21', 0, 0, 0]]);
    expect(periods(rows, 'month', '2027-01-14').map((p) => [p.from, p.rides, p.share])).toEqual([['2027-01-01', 3, 30000], ['2026-12-01', 1, 0], ['2026-11-01', 0, 0], ['2026-10-01', 0, 0]]);
  });
  it('keeps what a passenger still owes apart from what is sent', () => {
    expect(driverTotals(rows).map(([, n]) => n)).toEqual([10000, 10000, 10000]);
  });
});
