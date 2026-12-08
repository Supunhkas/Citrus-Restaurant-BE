import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  RestaurantSettings,
  RestaurantSettingsSchema,
} from '../../schema/settings/restaurant-settings.schema';
import { PaymentsModule } from '../payments/payments.module';
import {
  SettingsAdminController,
  SettingsController,
} from './settings.controller';
import { SettingsService } from './settings.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: RestaurantSettings.name, schema: RestaurantSettingsSchema },
    ]),
    PaymentsModule,
  ],
  controllers: [SettingsController, SettingsAdminController],
  providers: [SettingsService],
  exports: [SettingsService],
})
export class SettingsModule {}
