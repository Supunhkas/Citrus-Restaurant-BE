import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { Public } from 'src/common/decorators/public.decorator';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { CurrentUser } from 'src/common/decorators/current-user.decorator';
import { AuthenticatedUser } from 'src/common/interfaces/auth.interfaces';
import { SettingsService } from './settings.service';
import { UpdateSettingsDto } from './dto/update-settings.dto';

@Controller('settings')
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  // GET /settings — public: hours, prices and notices shown on the website
  @Public()
  @Get()
  getSettings() {
    return this.settingsService.get();
  }
}

@Controller('settings/admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class SettingsAdminController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get()
  getSettings() {
    return this.settingsService.get();
  }

  @Patch()
  updateSettings(
    @Body() dto: UpdateSettingsDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.settingsService.update(dto, user?.id);
  }
}
