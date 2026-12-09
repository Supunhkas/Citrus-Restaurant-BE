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

export interface ContactSettings {
  /** Display format, e.g. "(03) 9999 9999". The tel: link is derived from it. */
  phone: string;
  email: string;
  street: string;
  suburb: string;
  state: string;
  postcode: string;
}

/** Empty string = hide that link on the website. */
export interface LinkSettings {
  instagram: string;
  facebook: string;
  doordash: string;
  ubereats: string;
  googleReviews: string;
  googleMaps: string;
}

export interface PlatformStat {
  /** Free text so values like "4.7" are shown exactly as typed. */
  rating: string;
  /** Free text, e.g. "800+". */
  reviews: string;
  /** Delivery platforms only, e.g. "25-35 mins". */
  deliveryTime: string;
}

export interface PlatformSettings {
  doordash: PlatformStat;
  ubereats: PlatformStat;
  google: PlatformStat;
}

export interface RestaurantSettingsData {
  openingHours: DayHours[];
  closedDates: ClosedDate[];
  buffet: BuffetSettings;
  reservations: ReservationSettings;
  pickup: PickupSettings;
  notices: NoticeSettings;
  contact: ContactSettings;
  links: LinkSettings;
  platforms: PlatformSettings;
}
