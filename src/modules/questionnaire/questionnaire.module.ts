import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { AdminQuestionIoController } from './admin-question-io.controller';
import { AdminQuestionService } from './admin-question.service';
import { AdminQuestionnaireController } from './admin-questionnaire.controller';
import { AnswerRepository } from './answer.repository';
import { QuestionAnswerService } from './question-answer.service';
import { QuestionImportService } from './question-import.service';
import { QuestionRepository } from './question.repository';
import { QuestionnaireController } from './questionnaire.controller';

/**
 * The mandatory questionnaire (client docx, 10-12-2026): one common list for
 * every service, 4 questions before trainers are shown, the rest after the
 * booking. Exports `QuestionAnswerService` for `BookingService.create`.
 * It never imports `BookingModule`, so there is no cycle.
 */
@Module({
  imports: [AuditModule],
  controllers: [
    AdminQuestionIoController,
    AdminQuestionnaireController,
    QuestionnaireController,
  ],
  providers: [
    AdminQuestionService,
    QuestionAnswerService,
    QuestionImportService,
    QuestionRepository,
    AnswerRepository,
  ],
  exports: [QuestionAnswerService],
})
export class QuestionnaireModule {}
