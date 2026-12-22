import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  AllowAudience,
  CurrentUser,
  Roles,
} from '../../common/decorators/auth.decorators';
import { QuestionAnswerService } from './question-answer.service';
import { SubmitAnswersDto } from './dto/answer.dto';
import { AppQuestionsQueryDto } from './dto/question.dto';

/**
 * Customer app → the mandatory questionnaire. Signed-in customers only: the
 * questions are asked inside the booking flow, which already needs a token.
 */
@Controller('app')
@AllowAudience('app')
@Roles('CUSTOMER')
export class QuestionnaireController {
  constructor(private readonly service: QuestionAnswerService) {}

  @Get('questions')
  async list(
    @Query() query: AppQuestionsQueryDto,
    @CurrentUser('id') userId: string,
  ) {
    const rows = await this.service.appQuestions(userId, query.stage, query.categoryId);
    return { data: rows, meta: { count: rows.length, stage: query.stage } };
  }

  /** AFTER_BOOKING answers. Re-sending replaces the earlier answers. */
  @Post('bookings/:id/answers')
  async submit(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SubmitAnswersDto,
    @CurrentUser('id') userId: string,
  ) {
    return {
      data: await this.service.submitAfterBooking(userId, id, dto.answers),
      message: 'Answers saved',
    };
  }
}
