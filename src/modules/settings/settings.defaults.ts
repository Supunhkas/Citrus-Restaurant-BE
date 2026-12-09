import { DayHours, RestaurantSettingsData } from './settings.types';

const LUNCH = {
  name: 'Lunch',
  open: '11:30',
  close: '15:00',
  lastSeating: '13:30',
};
const DINNER = {
  name: 'Dinner',
  open: '17:00',
  close: '21:30',
  lastSeating: '20:00',
};

/**
 * Values written to the database the first time the app starts with no
 * settings document. After that, the admin Settings page is the source of
 * truth. Env vars are only consulted here so existing deployments keep their
 * deposit configuration on the first boot.
 */
export function buildDefaultSettings(env: {
  depositThreshold?: number;
  depositAmount?: number;
}): RestaurantSettingsData {
  const openingHours: DayHours[] = [0, 1, 2, 3, 4, 5, 6].map((day) =>
    day === 1
      ? { day, isOpen: false, sessions: [] }
      : { day, isOpen: true, sessions: [{ ...LUNCH }, { ...DINNER }] },
  );

  return {
    openingHours,
    closedDates: [],
    buffet: {
      regularPrice: 27,
      priceOverrides: [
        { day: 6, session: 'Dinner', price: 32, label: 'Saturday Dinner Buffet' },
      ],
      diningLimitMinutes: 90,
    },
    reservations: {
      depositEnabled: false,
      depositThreshold: env.depositThreshold ?? 4,
      depositAmount: env.depositAmount ?? 30,
      maxGuests: 15,
      maxCapacityPerSlot: 40,
      advanceBookingDays: 30,
    },
    pickup: {
      onlinePaymentEnabled: false,
    },
    notices: {
      diningLimit:
        'Dining is limited to 1.5 hours per table. If you need additional time, please contact the restaurant directly.',
      birthdayPolicy:
        "Celebrating a birthday? Please note we don't provide birthday plates, candles or decorations, but you're welcome to bring your own.",
      pickupPayment:
        'Place your order online and pay at the counter when you collect it.',
      reservationPolicies: ['15-minute grace period', '2-hour cancellation notice'],
    },
    // These mirror what used to be hardcoded across the website. The phone
    // is the real one used across the site; the email is still a placeholder — update it in Admin → Settings → Contact & Links.
    contact: {
      phone: '(03) 7012 7601',
      email: 'abcd@citrus.com.au',
      street: '252 St Georges Rd',
      suburb: 'Fitzroy North',
      state: 'VIC',
      postcode: '3068',
    },
    links: {
      instagram: 'https://instagram.com/citrusfitzroynorth',
      facebook: 'https://facebook.com/citrusfitzroy',
      doordash:
        'https://www.doordash.com/en/store/citrus-gate-fitzroy-north-676271',
      ubereats: 'https://www.ubereats.com',
      googleReviews: '',
      googleMaps: '',
    },
    platforms: {
      doordash: { rating: '4.7', reviews: '200+', deliveryTime: '25-35 mins' },
      ubereats: { rating: '4.8', reviews: '1500+', deliveryTime: '20-30 mins' },
      google: { rating: '4.7', reviews: '800+', deliveryTime: '' },
    },
  };
}
