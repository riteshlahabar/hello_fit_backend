import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';

export class CreateRoleDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name!: string;

  @IsString()
  @Matches(/^[a-z0-9]+(-[a-z0-9]+)*$/, {
    message: 'slug must be lower-case words separated by hyphens',
  })
  @MaxLength(80)
  slug!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  /** Permission ids. Omit to create the role with none. */
  @IsOptional()
  @IsUUID('4', { each: true })
  permissionIds?: string[];
}

/** `slug` is absent: tokens and seeds key off it, so it is immutable. */
export class UpdateRoleDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;
}

/** Replaces the role's permission set wholesale. */
export class SetRolePermissionsDto {
  @IsUUID('4', { each: true })
  permissionIds!: string[];
}
