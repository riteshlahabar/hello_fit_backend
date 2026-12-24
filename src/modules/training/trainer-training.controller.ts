import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import {
  AllowAudience,
  CurrentUser,
  Roles,
} from '../../common/decorators/auth.decorators';
import { SubmitTrainingDto } from './dto/submit-training.dto';
import { TrainerTrainingService } from './trainer-training.service';

/** Trainer app → Training. Approved trainers only, on their own record. */
@Controller('app/instructor/training')
@AllowAudience('app')
@Roles('INSTRUCTOR')
export class TrainerTrainingController {
  constructor(private readonly training: TrainerTrainingService) {}

  @Get()
  async view(@CurrentUser('id') userId: string) {
    return { data: await this.training.view(userId) };
  }

  /** 200 either way: a wrong answer is a result, not a failed request. */
  @Post()
  @HttpCode(200)
  async submit(@Body() dto: SubmitTrainingDto, @CurrentUser('id') userId: string) {
    const data = await this.training.submit(userId, dto.answers);
    return {
      data,
      message: data.passed
        ? 'Training completed'
        : 'Some answers are wrong. Correct them and submit again.',
    };
  }
}
