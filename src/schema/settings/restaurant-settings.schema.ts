import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema } from 'mongoose';
import type {
  BuffetSettings,
  ClosedDate,
  ContactSettings,
  DayHours,
  LinkSettings,
  NoticeSettings,
  PickupSettings,
  PlatformSettings,
  ReservationSettings,
} from '../../modules/settings/settings.types';

export type RestaurantSettingsDocument = HydratedDocument<RestaurantSettings>;

/**
 * Singleton document (key = 'default') holding everything the restaurant
 * owner can change from the admin Settings page. Nested sections are Mixed:
 * structure is enforced by UpdateSettingsDto, not by Mongoose.
 */
@Schema({ timestamps: true, collection: 'restaurant_settings' })
export class RestaurantSettings {
  @Prop({ required: true, unique: true, default: 'default' })
  key: string;

  @Prop({ type: [MongooseSchema.Types.Mixed], default: [] })
  openingHours: DayHours[];

  @Prop({ type: [MongooseSchema.Types.Mixed], default: [] })
  closedDates: ClosedDate[];

  @Prop({ type: MongooseSchema.Types.Mixed, required: true })
  buffet: BuffetSettings;

  @Prop({ type: MongooseSchema.Types.Mixed, required: true })
  reservations: ReservationSettings;

  @Prop({ type: MongooseSchema.Types.Mixed, required: true })
  pickup: PickupSettings;

  @Prop({ type: MongooseSchema.Types.Mixed, required: true })
  notices: NoticeSettings;

  // Added later than the sections above, so older documents don't have them;
  // SettingsService.toData fills in defaults for anything missing.
  @Prop({ type: MongooseSchema.Types.Mixed })
  contact?: ContactSettings;

  @Prop({ type: MongooseSchema.Types.Mixed })
  links?: LinkSettings;

  @Prop({ type: MongooseSchema.Types.Mixed })
  platforms?: PlatformSettings;

  @Prop({ type: String, default: null })
  updatedBy: string | null;
}

export const RestaurantSettingsSchema =
  SchemaFactory.createForClass(RestaurantSettings);
