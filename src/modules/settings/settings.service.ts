import {
  BadRequestException,
  Injectable,
  Logger,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  RestaurantSettings,
  RestaurantSettingsDocument,
} from '../../schema/settings/restaurant-settings.schema';
import { PaymentsService } from '../payments/payments.service';
import { UpdateSettingsDto } from './dto/update-settings.dto';
import { buildDefaultSettings } from './settings.defaults';
import { RestaurantSettingsData } from './settings.types';
import * as utils from './settings.utils';

const KEY = 'default';

@Injectable()
export class SettingsService implements OnModuleInit {
  private readonly logger = new Logger(SettingsService.name);
  private cache: RestaurantSettingsData | null = null;

  constructor(
    @InjectModel(RestaurantSettings.name)
    private readonly settingsModel: Model<RestaurantSettingsDocument>,
    private readonly configService: ConfigService,
    private readonly paymentsService: PaymentsService,
  ) {}

  async onModuleInit() {
    try {
      await this.ensureSeeded();
    } catch (err) {
      // Never block startup on this — get() seeds lazily as a fallback.
      this.logger.error(
        `Could not seed restaurant settings: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  private defaults(): RestaurantSettingsData {
    const num = (key: string) => {
      const v = this.configService.get<number>(key);
      return v === undefined || v === null ? undefined : Number(v);
    };
    return buildDefaultSettings({
      depositThreshold: num('reservation.depositThreshold'),
      depositAmount: num('reservation.depositAmount'),
    });
  }

  private async ensureSeeded(): Promise<RestaurantSettingsData> {
    const doc = await this.settingsModel
      .findOneAndUpdate(
        { key: KEY },
        { $setOnInsert: { key: KEY, ...this.defaults() } },
        { upsert: true, new: true },
      )
      .lean();
    this.cache = this.toData(doc);
    return this.cache;
  }

  /**
   * Normalises the stored document to exactly the shape UpdateSettingsDto
   * accepts. Sections are Mixed, so a field dropped from the schema (or
   * written by an older version) would otherwise be echoed back to the admin
   * form and then rejected by forbidNonWhitelisted on the next save.
   */
  private toData(doc: any): RestaurantSettingsData {
    const d = this.defaults();
    const b = doc.buffet ?? d.buffet;
    const r = { ...d.reservations, ...(doc.reservations ?? {}) };
    const n = { ...d.notices, ...(doc.notices ?? {}) };
    // Older documents predate these sections — fall back to the defaults.
    // Only known keys are copied so a stray stored field can never be echoed
    // back to the admin form and rejected by forbidNonWhitelisted on save.
    const pick = <T extends object>(base: T, stored: any): T => {
      const out: any = {};
      for (const k of Object.keys(base)) {
        out[k] = typeof stored?.[k] === 'string' ? stored[k] : (base as any)[k];
      }
      return out as T;
    };
    return {
      openingHours: [...(doc.openingHours ?? d.openingHours)]
        .map((h: any) => ({
          day: h.day,
          isOpen: !!h.isOpen,
          sessions: (h.sessions ?? []).map((s: any) => ({
            name: s.name,
            open: s.open,
            close: s.close,
            lastSeating: s.lastSeating,
          })),
        }))
        .sort((a, b) => a.day - b.day),
      closedDates: (doc.closedDates ?? []).map((c: any) => ({
        date: c.date,
        ...(c.reason ? { reason: c.reason } : {}),
      })),
      buffet: {
        regularPrice: b.regularPrice,
        diningLimitMinutes: b.diningLimitMinutes ?? d.buffet.diningLimitMinutes,
        priceOverrides: (b.priceOverrides ?? []).map((o: any) => ({
          day: o.day,
          session: o.session,
          price: o.price,
          ...(o.label ? { label: o.label } : {}),
        })),
      },
      reservations: {
        depositEnabled: !!r.depositEnabled,
        depositThreshold: r.depositThreshold,
        depositAmount: r.depositAmount,
        maxGuests: r.maxGuests,
        maxCapacityPerSlot: r.maxCapacityPerSlot,
        advanceBookingDays: r.advanceBookingDays,
      },
      pickup: {
        onlinePaymentEnabled: !!doc.pickup?.onlinePaymentEnabled,
      },
      notices: {
        diningLimit: n.diningLimit ?? '',
        birthdayPolicy: n.birthdayPolicy ?? '',
        pickupPayment: n.pickupPayment ?? '',
        reservationPolicies: n.reservationPolicies ?? [],
      },
      contact: pick(d.contact, doc.contact),
      links: pick(d.links, doc.links),
      platforms: {
        doordash: pick(d.platforms.doordash, doc.platforms?.doordash),
        ubereats: pick(d.platforms.ubereats, doc.platforms?.ubereats),
        google: pick(d.platforms.google, doc.platforms?.google),
      },
    };
  }

  async get(): Promise<RestaurantSettingsData> {
    if (this.cache) return this.cache;
    return this.ensureSeeded();
  }

  async update(
    dto: UpdateSettingsDto,
    userId?: string,
  ): Promise<RestaurantSettingsData> {
    this.validate(dto);

    if (dto.pickup?.onlinePaymentEnabled && !this.paymentsService.isInitialized) {
      throw new BadRequestException(
        'Online payment cannot be enabled: Stripe is not configured on the server.',
      );
    }
    if (dto.reservations?.depositEnabled && !this.paymentsService.isInitialized) {
      throw new BadRequestException(
        'Deposits cannot be enabled: Stripe is not configured on the server.',
      );
    }

    await this.get(); // make sure the document exists
    const $set: Record<string, unknown> = { updatedBy: userId ?? null };
    for (const key of [
      'openingHours',
      'closedDates',
      'buffet',
      'reservations',
      'pickup',
      'notices',
      'contact',
      'links',
      'platforms',
    ] as const) {
      if (dto[key] !== undefined) $set[key] = dto[key];
    }

    const doc = await this.settingsModel
      .findOneAndUpdate({ key: KEY }, { $set }, { new: true })
      .lean();
    this.cache = this.toData(doc);
    this.logger.log(`Restaurant settings updated by ${userId ?? 'unknown'}`);
    return this.cache;
  }

  /** Cross-field rules class-validator can't express. */
  private validate(dto: UpdateSettingsDto) {
    if (dto.openingHours) {
      const days = dto.openingHours.map((d) => d.day);
      if (new Set(days).size !== days.length) {
        throw new BadRequestException('Each weekday may only appear once.');
      }
      for (const d of dto.openingHours) {
        for (const s of d.sessions) {
          const open = utils.toMinutes(s.open);
          const close = utils.toMinutes(s.close);
          const last = utils.toMinutes(s.lastSeating);
          if (!(open < close)) {
            throw new BadRequestException(
              `${utils.DAY_NAMES[d.day]} ${s.name}: opening time must be before closing time.`,
            );
          }
          if (last < open || last > close) {
            throw new BadRequestException(
              `${utils.DAY_NAMES[d.day]} ${s.name}: last seating must be between opening and closing time.`,
            );
          }
        }
      }
    }
  }

  // ── Helpers for other modules ──────────────────────────────────────────────

  async isBookable(date: string, time: string) {
    return utils.isBookable(await this.get(), date, time);
  }

  async getBuffetPrice(date: string, time: string) {
    return utils.getBuffetPrice(await this.get(), date, time);
  }

  async requiresDeposit(guests: number) {
    return utils.requiresDeposit(await this.get(), guests);
  }
}
