// Shape of the single restaurant-settings document. Kept as plain interfaces
// (stored as Mixed sub-documents) so the admin UI can evolve the structure
// without schema migrations; UpdateSettingsDto is what enforces validity.

export interface ServiceSession {
  /** Display name, e.g. "Lunch" or "Dinner". Also used to match price overrides. */
  name: string;
  /** HH:mm, 24-hour */
  open: string;
  /** HH:mm, 24-hour */
  close: string;
  /** Latest bookable start time, HH:mm. Must be between open and close. */
  lastSeating: string;
}

export interface DayHours {
  /** 0 = Sunday … 6 = Saturday */
  day: number;
  isOpen: boolean;
  sessions: ServiceSession[];
}

export interface ClosedDate {
  /** YYYY-MM-DD */
  date: string;
  reason?: string;
}

export interface BuffetPriceOverride {
  /** 0 = Sunday … 6 = Saturday */
  day: number;
  /** Session name the override applies to (case-insensitive) */
  session: string;
  price: number;
  label?: string;
}

export interface BuffetSettings {
  regularPrice: number;
  priceOverrides: BuffetPriceOverride[];
  diningLimitMinutes: number;
}

export interface ReservationSettings {
  depositEnabled: boolean;
  depositThreshold: number;
  depositAmount: number;
  maxGuests: number;
  maxCapacityPerSlot: number;
  advanceBookingDays: number;
}

export interface PickupSettings {
  onlinePaymentEnabled: boolean;
}

export interface NoticeSettings {
  diningLimit: string;
  birthdayPolicy: string;
  pickupPayment: string;
  reservationPolicies: string[];
}

export interface RestaurantSettingsData {
  openingHours: DayHours[];
  closedDates: ClosedDate[];
  buffet: BuffetSettings;
  reservations: ReservationSettings;
  pickup: PickupSettings;
  notices: NoticeSettings;
}
