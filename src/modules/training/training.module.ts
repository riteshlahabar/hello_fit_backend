import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { AdminTrainingQuestionController } from './admin-training-question.controller';
import { AdminTrainingQuestionService } from './admin-training-question.service';
import { TrainerTrainingController } from './trainer-training.controller';
import { TrainerTrainingService } from './trainer-training.service';
import { TrainingQuestionIoService } from './training-question-io.service';
import { TrainingQuestionRepository } from './training-question.repository';

/**
 * Trainer training (client, 24-12-2026): admin's Yes/No questions, answered in
 * the trainer app after approval. `training-gate.ts` is a plain function that
 * `availability/instructor-gate.ts` calls, so no module imports the other.
 */
@Module({
  imports: [AuditModule],
  controllers: [AdminTrainingQuestionController, TrainerTrainingController],
  providers: [
    AdminTrainingQuestionService,
    TrainingQuestionIoService,
    TrainerTrainingService,
    TrainingQuestionRepository,
  ],
})
export class TrainingModule {}
