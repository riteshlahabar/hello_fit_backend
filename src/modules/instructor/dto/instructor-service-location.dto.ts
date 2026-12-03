import { IsOptional, IsString, Length, Matches } from 'class-validator';

/**
 * The provider's service-area search and list (trainer app page 18).
 *
 * Only the `placeId` is taken from the client on save. Everything shown on the
 * row — address, city, PIN, coordinate — is re-read from Google server-side,
 * so a tampered payload cannot store an address Google never returned, and the
 * two surfaces can never drift apart.
 */
export class SuggestPlacesQueryDto {
  /**
   * Three characters minimum: a one- or two-letter query matches most of India
   * and is a billed call for nothing.
   */
  @IsString()
  @Length(3, 120)
  q!: string;

  /**
   * Groups one typing burst into a single billed autocomplete session. The app
   * sends the same token for every keystroke and a fresh one after a pick.
   */
  @IsOptional()
  @IsString()
  @Length(8, 64)
  sessionToken?: string;
}

export class AddServiceLocationDto {
  /**
   * Google's own place id, straight from the suggestion the provider tapped.
   *
   * `manual:<address>` is accepted too, and only works while no key is
   * configured — see `StubPlacesProvider`.
   */
  @IsString()
  @Length(3, 255)
  @Matches(/^[\w:\-.,'()\s&/]+$/u, {
    message: 'placeId is not a valid Google place id',
  })
  placeId!: string;

  @IsOptional()
  @IsString()
  @Length(8, 64)
  sessionToken?: string;
}
