import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import {
  AllowAudience,
  RequirePermissions,
} from '../../../common/decorators/auth.decorators';
import { RulesSignatureService } from './rules-signature.service';

/**
 * The signature on the trainer page, view only. The same permission as the
 * trainer's KYC documents, and like them it answers with a link that expires.
 */
@Controller('admin/instructors')
@AllowAudience('admin')
export class AdminInstructorRulesController {
  constructor(private readonly signatures: RulesSignatureService) {}

  @Get(':id/rules-signature')
  @RequirePermissions('instructors:view')
  async signature(@Param('id', ParseUUIDPipe) id: string) {
    return { data: await this.signatures.forAdmin(id) };
  }
}
