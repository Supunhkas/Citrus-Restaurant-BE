import {
  DayHours,
  RestaurantSettingsData,
  ServiceSession,
} from './settings.types';

export const DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

/** "HH:mm" → minutes since midnight. Returns NaN for malformed input. */
export function toMinutes(time: string): number {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time ?? '');
  if (!match) return NaN;
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * Day of week for a "YYYY-MM-DD" (or ISO) date string, computed from the
 * calendar date itself — never from the server's timezone — so a Saturday
 * booking is a Saturday regardless of where the server runs.
 */
export function dayOfWeek(date: string): number {
  const [y, m, d] = date.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function getDayHours(
  settings: RestaurantSettingsData,
  day: number,
): DayHours | undefined {
  return settings.openingHours.find((h) => h.day === day);
}

/** The session whose bookable window (open → lastSeating) contains `time`. */
export function findSession(
  settings: RestaurantSettingsData,
  date: string,
  time: string,
): ServiceSession | undefined {
  const hours = getDayHours(settings, dayOfWeek(date));
  if (!hours?.isOpen) return undefined;
  const t = toMinutes(time);
  return hours.sessions.find(
    (s) => t >= toMinutes(s.open) && t <= toMinutes(s.lastSeating),
  );
}

export function isBookable(
  settings: RestaurantSettingsData,
  date: string,
  time: string,
): { ok: true } | { ok: false; reason: string } {
  const day = dayOfWeek(date);
  const closed = settings.closedDates.find(
    (c) => c.date === date.slice(0, 10),
  );
  if (closed) {
    return {
      ok: false,
      reason: `We are closed on this date${closed.reason ? ` (${closed.reason})` : ''}.`,
    };
  }

  const hours = getDayHours(settings, day);
  if (!hours?.isOpen || hours.sessions.length === 0) {
    return { ok: false, reason: `We are closed on ${DAY_NAMES[day]}s.` };
  }

  if (!findSession(settings, date, time)) {
    const windows = hours.sessions
      .map((s) => `${s.name} ${s.open}–${s.lastSeating}`)
      .join(', ');
    return {
      ok: false,
      reason: `Please choose a time within our booking hours on ${DAY_NAMES[day]}: ${windows}.`,
    };
  }

  return { ok: true };
}

/** Buffet price per person for a given date/time, applying day+session overrides. */
export function getBuffetPrice(
  settings: RestaurantSettingsData,
  date: string,
  time: string,
): number {
  const day = dayOfWeek(date);
  const session = findSession(settings, date, time);
  if (session) {
    const override = settings.buffet.priceOverrides.find(
      (o) =>
        o.day === day &&
        o.session.trim().toLowerCase() === session.name.trim().toLowerCase(),
    );
    if (override) return override.price;
  }
  return settings.buffet.regularPrice;
}

export function requiresDeposit(
  settings: RestaurantSettingsData,
  guests: number,
): boolean {
  return (
    settings.reservations.depositEnabled &&
    guests > settings.reservations.depositThreshold
  );
}
