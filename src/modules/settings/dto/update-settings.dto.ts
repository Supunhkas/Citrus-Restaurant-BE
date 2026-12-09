import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDefined,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const HHMM_MSG = 'must be a 24-hour time in HH:mm format';

export class ServiceSessionDto {
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  name: string;

  @Matches(HHMM, { message: `open ${HHMM_MSG}` })
  open: string;

  @Matches(HHMM, { message: `close ${HHMM_MSG}` })
  close: string;

  @Matches(HHMM, { message: `lastSeating ${HHMM_MSG}` })
  lastSeating: string;
}

export class DayHoursDto {
  @IsInt()
  @Min(0)
  @Max(6)
  day: number;

  @IsBoolean()
  isOpen: boolean;

  @IsArray()
  @ArrayMaxSize(6)
  @ValidateNested({ each: true })
  @Type(() => ServiceSessionDto)
  sessions: ServiceSessionDto[];
}

export class ClosedDateDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must be YYYY-MM-DD' })
  date: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  reason?: string;
}

export class BuffetPriceOverrideDto {
  @IsInt()
  @Min(0)
  @Max(6)
  day: number;

  @IsString()
  @MinLength(1)
  @MaxLength(40)
  session: string;

  @IsNumber()
  @Min(0)
  price: number;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  label?: string;
}

export class BuffetSettingsDto {
  @IsNumber()
  @Min(0)
  regularPrice: number;

  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => BuffetPriceOverrideDto)
  priceOverrides: BuffetPriceOverrideDto[];

  @IsInt()
  @Min(0)
  @Max(600)
  diningLimitMinutes: number;
}

export class ReservationSettingsDto {
  @IsBoolean()
  depositEnabled: boolean;

  @IsInt()
  @Min(0)
  depositThreshold: number;

  @IsNumber()
  @Min(0)
  depositAmount: number;

  @IsInt()
  @Min(1)
  @Max(200)
  maxGuests: number;

  @IsInt()
  @Min(1)
  @Max(1000)
  maxCapacityPerSlot: number;

  @IsInt()
  @Min(1)
  @Max(365)
  advanceBookingDays: number;
}

export class PickupSettingsDto {
  @IsBoolean()
  onlinePaymentEnabled: boolean;
}

export class NoticeSettingsDto {
  @IsString()
  @MaxLength(500)
  diningLimit: string;

  @IsString()
  @MaxLength(500)
  birthdayPolicy: string;

  @IsString()
  @MaxLength(500)
  pickupPayment: string;

  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  reservationPolicies: string[];
}

const OPTIONAL_URL = /^$|^https?:\/\/\S+$/;
const OPTIONAL_URL_MSG = 'must be empty or a full link starting with http:// or https://';
const OPTIONAL_EMAIL = /^$|^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class ContactSettingsDto {
  @IsString()
  @MaxLength(40)
  phone: string;

  @Matches(OPTIONAL_EMAIL, { message: 'email must be empty or a valid email address' })
  @MaxLength(120)
  email: string;

  @IsString()
  @MaxLength(120)
  street: string;

  @IsString()
  @MaxLength(80)
  suburb: string;

  @IsString()
  @MaxLength(20)
  state: string;

  @IsString()
  @MaxLength(10)
  postcode: string;
}

export class LinkSettingsDto {
  @Matches(OPTIONAL_URL, { message: `instagram ${OPTIONAL_URL_MSG}` })
  @MaxLength(500)
  instagram: string;

  @Matches(OPTIONAL_URL, { message: `facebook ${OPTIONAL_URL_MSG}` })
  @MaxLength(500)
  facebook: string;

  @Matches(OPTIONAL_URL, { message: `doordash ${OPTIONAL_URL_MSG}` })
  @MaxLength(500)
  doordash: string;

  @Matches(OPTIONAL_URL, { message: `ubereats ${OPTIONAL_URL_MSG}` })
  @MaxLength(500)
  ubereats: string;

  @Matches(OPTIONAL_URL, { message: `googleReviews ${OPTIONAL_URL_MSG}` })
  @MaxLength(500)
  googleReviews: string;

  @Matches(OPTIONAL_URL, { message: `googleMaps ${OPTIONAL_URL_MSG}` })
  @MaxLength(500)
  googleMaps: string;
}

export class PlatformStatDto {
  @IsString()
  @MaxLength(20)
  rating: string;

  @IsString()
  @MaxLength(20)
  reviews: string;

  @IsString()
  @MaxLength(30)
  deliveryTime: string;
}

export class PlatformSettingsDto {
  @IsDefined()
  @ValidateNested()
  @Type(() => PlatformStatDto)
  doordash: PlatformStatDto;

  @IsDefined()
  @ValidateNested()
  @Type(() => PlatformStatDto)
  ubereats: PlatformStatDto;

  @IsDefined()
  @ValidateNested()
  @Type(() => PlatformStatDto)
  google: PlatformStatDto;
}

/**
 * Every section is optional; a section that is sent replaces the stored
 * section entirely, so each one must be complete and valid on its own.
 * Cross-field rules (open < lastSeating ≤ close, one entry per weekday) are
 * checked in SettingsService.update.
 */
export class UpdateSettingsDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(7)
  @ValidateNested({ each: true })
  @Type(() => DayHoursDto)
  openingHours?: DayHoursDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => ClosedDateDto)
  closedDates?: ClosedDateDto[];

  @IsOptional()
  @ValidateNested()
  @Type(() => BuffetSettingsDto)
  buffet?: BuffetSettingsDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => ReservationSettingsDto)
  reservations?: ReservationSettingsDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => PickupSettingsDto)
  pickup?: PickupSettingsDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => NoticeSettingsDto)
  notices?: NoticeSettingsDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => ContactSettingsDto)
  contact?: ContactSettingsDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => LinkSettingsDto)
  links?: LinkSettingsDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => PlatformSettingsDto)
  platforms?: PlatformSettingsDto;
}
