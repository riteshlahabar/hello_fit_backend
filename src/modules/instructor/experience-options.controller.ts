import { Controller, Get } from '@nestjs/common';
import { trainerExperienceOptions } from './experience-view';
import { SettingsService } from '../settings/settings.service';
import { AllowAudience, Roles } from '../../common/decorators/auth.decorators';

/**
 * The radio list page 16 draws (client, 02-12-2026).
 *
 * A controller of its own rather than a tenth route on
 * `instructor-onboarding.controller.ts`, which is at its line budget
 * (`state/backend-conventions.md`). It also reads correctly: this route
 * returns a **setting**, not anything about the caller, and is the reason the
 * four options are never written into the app.
 */
@Controller('app/instructor/experience-options')
@AllowAudience('app')
export class ExperienceOptionsController {
  constructor(private readonly settings: SettingsService) {}

  /**
   * Every option, in the client's order, each naming the certificates it makes
   * mandatory. `CUSTOMER` is allowed for the same reason `apply` is: the
   * wizard is open before the INSTRUCTOR role exists.
   */
  @Get()
  @Roles('CUSTOMER', 'INSTRUCTOR')
  list() {
    return {
      data: trainerExperienceOptions(this.settings.get('experience')),
      message: 'Experience options',
    };
  }
}
