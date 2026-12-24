import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import {
  rowErrors,
  type RowError,
  type SheetRow,
} from '../../common/tabular/tabular-reader';
import { SaveQuestionDto } from './dto/question.dto';
import type { ImportedQuestion } from './question-import.rules';
import { IMPORT_FIELD_BY_HEADER, rowToPlain, unknownTier } from './question-tabular';
import { checkQuestion } from './question.rules';

const REQUIRED_HEADERS = ['question', 'stage', 'answer type'];

/** Every row through the create rules, or a 400 naming each row and field. */
export function validRows(sheet: SheetRow[]): ImportedQuestion[] {
  const missing = REQUIRED_HEADERS.filter((h) => !(h in sheet[0].cells));
  if (missing.length) {
    throw rowErrors(
      missing.map((h) => ({ row: 1, field: IMPORT_FIELD_BY_HEADER[h], message: `Missing column "${h}"` })),
    );
  }

  const errors: RowError[] = [];
  const valid: ImportedQuestion[] = [];

  for (const { row, cells } of sheet) {
    const badTier = unknownTier(cells);
    if (badTier) {
      errors.push({ row, field: 'allowedExperienceOptions', message: badTier });
      continue;
    }
    const dto = plainToInstance(SaveQuestionDto, rowToPlain(cells));
    const found = validateSync(dto, { whitelist: true });
    if (found.length) {
      for (const e of found) {
        errors.push({ row, field: e.property, message: Object.values(e.constraints ?? {})[0] ?? 'Invalid' });
      }
      continue;
    }
    const checked = checkQuestion({
      stage: dto.stage,
      answerType: dto.answerType,
      options: dto.options,
      allowedExperienceOptions: dto.allowedExperienceOptions ?? [],
    });
    if ('error' in checked) {
      errors.push({ row, ...checked.error });
      continue;
    }
    valid.push({
      row,
      question: dto.question.trim(),
      stage: dto.stage,
      answerType: dto.answerType,
      options: checked.options,
      // Without the column the file says nothing about tiers.
      allowedExperienceOptions:
        'tiers shown' in cells ? (dto.allowedExperienceOptions ?? []) : undefined,
      sortOrder: dto.sortOrder,
      isActive: dto.isActive,
    });
  }
  if (errors.length) throw rowErrors(errors);
  return valid;
}
