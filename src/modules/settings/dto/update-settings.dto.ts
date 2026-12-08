import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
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
}
