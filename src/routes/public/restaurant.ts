import { Router } from 'express';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { RESTAURANT } from '../../config/restaurant.js';
import { availablePickupDates, isOpenNow, pickupSlotsForDate, toDateString } from '../../lib/hours.js';
import { badRequest } from '../../lib/errors.js';
import { parse } from '../../lib/validate.js';

export const restaurantRouter = Router();

restaurantRouter.get('/', (_req, res) => {
  const now = new Date();
  res.json({
    name: RESTAURANT.name,
    tagline: RESTAURANT.tagline,
    category: RESTAURANT.category,
    address: RESTAURANT.address,
    phone: RESTAURANT.phone,
    phoneE164: RESTAURANT.phoneE164,
    email: RESTAURANT.email,
    instagram: RESTAURANT.instagram,
    timezone: env.TIMEZONE,
    hours: RESTAURANT.hoursDisplay,
    hoursByDay: Object.entries(RESTAURANT.hours).map(([day, h]) => ({ day: Number(day), open: h.open, close: h.close })),
    isOpenNow: isOpenNow(now),
    localDate: toDateString(now),
    pickup: {
      leadMinutes: env.PICKUP_LEAD_MINUTES,
      slotMinutes: env.PICKUP_SLOT_MINUTES,
      maxDaysAhead: env.PICKUP_MAX_DAYS_AHEAD,
    },
    taxRate: env.TAX_RATE,
    currency: env.CURRENCY,
    paymentsProvider: env.PAYMENTS_PROVIDER,
  });
});

const slotsQuery = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() });

restaurantRouter.get('/pickup-slots', (req, res) => {
  const { date } = parse(slotsQuery, req.query);
  const now = new Date();
  const dates = availablePickupDates(now);
  const target = date ?? dates[0]!.date;
  if (!dates.some((d) => d.date === target)) {
    throw badRequest(`date must be between ${dates[0]!.date} and ${dates[dates.length - 1]!.date}`);
  }
  const result = pickupSlotsForDate(target, now);
  if (!result) throw badRequest('Invalid date');
  res.json({
    date: target,
    isOpen: result.schedule.isOpen,
    open: result.schedule.open ?? null,
    close: result.schedule.close ?? null,
    slots: result.slots,
    dates: dates.map((d) => ({ date: d.date, weekday: d.weekday, isOpen: d.isOpen, open: d.open ?? null, close: d.close ?? null })),
  });
});
