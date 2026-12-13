/**
 * Static business details from the PRD. Change here if the restaurant moves
 * or changes hours; the /api/restaurant endpoint and pickup-slot logic read from this.
 */
export type DayOfWeek = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = Sunday

export interface DayHours {
  /** "HH:MM" 24h local time */
  open: string;
  close: string;
}

export const RESTAURANT = {
  name: 'Green Hands African Restaurant',
  tagline: 'Honest West and East African food, cooked from scratch with real spices and a family-kitchen welcome.',
  category: 'Restaurant / Fast food',
  address: {
    line1: '7900 Governor Ritchie Highway',
    line2: 'No. E113',
    city: 'Glen Burnie',
    state: 'MD',
    postalCode: '21061',
    country: 'US',
    formatted: '7900 Governor Ritchie Highway, No. E113, Glen Burnie, MD 21061',
  },
  phone: '(410) 412-6694',
  phoneE164: '+14104126694',
  email: 'greenhandsrestaurant@yahoo.com',
  instagram: 'greenhandsresturant',
  /** Weekly opening hours keyed by JS day-of-week. Missing day = closed. */
  hours: {
    0: { open: '11:00', close: '18:00' }, // Sunday
    2: { open: '11:00', close: '20:00' }, // Tuesday
    3: { open: '11:00', close: '20:00' },
    4: { open: '11:00', close: '20:00' },
    5: { open: '11:00', close: '20:00' },
    6: { open: '11:00', close: '20:00' }, // Saturday
  } as Partial<Record<DayOfWeek, DayHours>>,
  hoursDisplay: [
    { days: 'Monday', hours: 'Closed' },
    { days: 'Tuesday - Saturday', hours: '11:00 am - 8:00 pm' },
    { days: 'Sunday', hours: '11:00 am - 6:00 pm' },
  ],
};
