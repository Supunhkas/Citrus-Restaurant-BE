import { buildDefaultSettings } from './settings.defaults';
import {
  dayOfWeek,
  getBuffetPrice,
  isBookable,
  requiresDeposit,
} from './settings.utils';

describe('settings.utils', () => {
  const settings = buildDefaultSettings({});

  // 2026-12-07 is a Monday; 12-08 Tue; 12-12 Sat
  const MON = '2026-12-07';
  const TUE = '2026-12-08';
  const SAT = '2026-12-12';

  it('computes weekday from the calendar date', () => {
    expect(dayOfWeek(MON)).toBe(1);
    expect(dayOfWeek(SAT)).toBe(6);
    expect(dayOfWeek('2026-12-12T00:00:00.000Z')).toBe(6);
  });

  describe('isBookable', () => {
    it('rejects Mondays', () => {
      expect(isBookable(settings, MON, '12:00').ok).toBe(false);
    });

    it('accepts lunch and dinner times inside the booking window', () => {
      expect(isBookable(settings, TUE, '11:30').ok).toBe(true);
      expect(isBookable(settings, TUE, '13:30').ok).toBe(true);
      expect(isBookable(settings, TUE, '17:00').ok).toBe(true);
      expect(isBookable(settings, SAT, '20:00').ok).toBe(true);
    });

    it('rejects times between sessions and after last seating', () => {
      expect(isBookable(settings, TUE, '15:30').ok).toBe(false);
      expect(isBookable(settings, TUE, '20:30').ok).toBe(false);
      expect(isBookable(settings, TUE, '21:45').ok).toBe(false);
      expect(isBookable(settings, TUE, '10:00').ok).toBe(false);
    });

    it('rejects closed dates', () => {
      const s = {
        ...settings,
        closedDates: [{ date: '2026-12-25', reason: 'Christmas Day' }],
      };
      const result = isBookable(s, '2026-12-25', '12:00');
      expect(result.ok).toBe(false);
    });
  });

  describe('getBuffetPrice', () => {
    it('charges the regular price on weekday lunch and dinner', () => {
      expect(getBuffetPrice(settings, TUE, '12:00')).toBe(27);
      expect(getBuffetPrice(settings, TUE, '18:00')).toBe(27);
    });

    it('charges the Saturday dinner override', () => {
      expect(getBuffetPrice(settings, SAT, '18:00')).toBe(32);
      expect(getBuffetPrice(settings, SAT, '12:00')).toBe(27);
    });
  });

  describe('requiresDeposit', () => {
    it('is off by default', () => {
      expect(requiresDeposit(settings, 10)).toBe(false);
    });

    it('applies above the threshold when enabled', () => {
      const s = {
        ...settings,
        reservations: { ...settings.reservations, depositEnabled: true },
      };
      expect(requiresDeposit(s, 4)).toBe(false);
      expect(requiresDeposit(s, 5)).toBe(true);
    });
  });
});
