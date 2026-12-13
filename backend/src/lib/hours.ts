import { env } from '../config/env.js';
import { RESTAURANT, type DayOfWeek } from '../config/restaurant.js';

const MINUTE = 60_000;

interface ZonedParts {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: DayOfWeek;
}

const WEEKDAYS: Record<string, DayOfWeek> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

const formatterCache = new Map<string, Intl.DateTimeFormat>();
function formatter(tz: string): Intl.DateTimeFormat {
  let f = formatterCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      weekday: 'short',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatterCache.set(tz, f);
  }
  return f;
}

/** Breaks a UTC instant into wall-clock parts in the given IANA time zone. */
export function zonedParts(date: Date, tz = env.TIMEZONE): ZonedParts {
  const parts: Record<string, string> = {};
  for (const p of formatter(tz).formatToParts(date)) parts[p.type] = p.value;
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour) % 24,
    minute: Number(parts.minute),
    second: Number(parts.second),
    weekday: WEEKDAYS[parts.weekday] ?? 0,
  };
}

function tzOffsetMs(date: Date, tz: string): number {
  const p = zonedParts(date, tz);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const truncated = Math.floor(date.getTime() / 1000) * 1000;
  return asUtc - truncated;
}

/** Converts a wall-clock time in `tz` to a UTC instant (handles DST shifts). */
export function zonedToUtc(year: number, month: number, day: number, hour: number, minute: number, tz = env.TIMEZONE): Date {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  let offset = tzOffsetMs(new Date(guess), tz);
  let result = guess - offset;
  const offset2 = tzOffsetMs(new Date(result), tz);
  if (offset2 !== offset) result = guess - offset2;
  return new Date(result);
}

export function toDateString(date: Date, tz = env.TIMEZONE): string {
  const p = zonedParts(date, tz);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

export function parseDateString(s: string): { year: number; month: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
  return { year, month, day };
}

function parseHHMM(s: string): [number, number] {
  const [h, m] = s.split(':').map(Number);
  return [h, m];
}

export interface DaySchedule {
  date: string;
  weekday: DayOfWeek;
  isOpen: boolean;
  open?: string;
  close?: string;
  openAt?: Date;
  closeAt?: Date;
}

export function scheduleForDate(dateStr: string, tz = env.TIMEZONE): DaySchedule | null {
  const d = parseDateString(dateStr);
  if (!d) return null;
  const noon = zonedToUtc(d.year, d.month, d.day, 12, 0, tz);
  const weekday = zonedParts(noon, tz).weekday;
  const hours = RESTAURANT.hours[weekday];
  if (!hours) return { date: dateStr, weekday, isOpen: false };
  const [oh, om] = parseHHMM(hours.open);
  const [ch, cm] = parseHHMM(hours.close);
  return {
    date: dateStr,
    weekday,
    isOpen: true,
    open: hours.open,
    close: hours.close,
    openAt: zonedToUtc(d.year, d.month, d.day, oh, om, tz),
    closeAt: zonedToUtc(d.year, d.month, d.day, ch, cm, tz),
  };
}

export function formatTimeLabel(date: Date, tz = env.TIMEZONE): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(date);
}

export interface PickupSlot {
  /** ISO-8601 UTC instant to send back in POST /api/orders */
  time: string;
  /** Human label in the restaurant's local time, e.g. "11:15 AM" */
  label: string;
}

/** Returns the orderable pickup slots for a calendar date, given the current time. */
export function pickupSlotsForDate(dateStr: string, now = new Date()): { schedule: DaySchedule; slots: PickupSlot[] } | null {
  const schedule = scheduleForDate(dateStr);
  if (!schedule) return null;
  if (!schedule.isOpen || !schedule.openAt || !schedule.closeAt) return { schedule, slots: [] };

  const slotMs = env.PICKUP_SLOT_MINUTES * MINUTE;
  const earliest = now.getTime() + env.PICKUP_LEAD_MINUTES * MINUTE;
  const lastSlot = schedule.closeAt.getTime() - env.PICKUP_LAST_SLOT_BEFORE_CLOSE_MINUTES * MINUTE;

  let t = schedule.openAt.getTime();
  if (earliest > t) t += Math.ceil((earliest - t) / slotMs) * slotMs;

  const slots: PickupSlot[] = [];
  for (; t <= lastSlot; t += slotMs) {
    const d = new Date(t);
    slots.push({ time: d.toISOString(), label: formatTimeLabel(d) });
  }
  return { schedule, slots };
}

/** The dates a customer may currently choose from (today through PICKUP_MAX_DAYS_AHEAD). */
export function availablePickupDates(now = new Date()): DaySchedule[] {
  const out: DaySchedule[] = [];
  for (let i = 0; i <= env.PICKUP_MAX_DAYS_AHEAD; i++) {
    const d = new Date(now.getTime() + i * 24 * 60 * MINUTE);
    const s = scheduleForDate(toDateString(d));
    if (s) out.push(s);
  }
  return out;
}

/** True when `pickupTime` is exactly one of the slots the API would offer right now. */
export function isValidPickupTime(pickupTime: Date, now = new Date()): { ok: true } | { ok: false; reason: string } {
  const dateStr = toDateString(pickupTime);
  const maxDate = toDateString(new Date(now.getTime() + env.PICKUP_MAX_DAYS_AHEAD * 24 * 60 * MINUTE));
  if (dateStr < toDateString(now)) return { ok: false, reason: 'Pickup time is in the past' };
  if (dateStr > maxDate) return { ok: false, reason: `Pickup must be within ${env.PICKUP_MAX_DAYS_AHEAD} days` };
  const result = pickupSlotsForDate(dateStr, now);
  if (!result) return { ok: false, reason: 'Invalid pickup date' };
  if (!result.schedule.isOpen) return { ok: false, reason: 'The restaurant is closed on that day' };
  const iso = pickupTime.toISOString();
  if (!result.slots.some((s) => s.time === iso)) {
    return { ok: false, reason: 'Pickup time is not an available slot. Fetch /api/restaurant/pickup-slots and choose one of the returned times.' };
  }
  return { ok: true };
}

export function isOpenNow(now = new Date()): boolean {
  const p = zonedParts(now);
  const hours = RESTAURANT.hours[p.weekday];
  if (!hours) return false;
  const cur = p.hour * 60 + p.minute;
  const [oh, om] = parseHHMM(hours.open);
  const [ch, cm] = parseHHMM(hours.close);
  return cur >= oh * 60 + om && cur < ch * 60 + cm;
}
