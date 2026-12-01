import { Transform } from 'class-transformer';
import { Matches, MaxLength } from 'class-validator';
import { COMMUNITY_SLUG_MAX_LENGTH } from '../../community.validators';

export class V1CommunityRouteParamsDto {
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @Matches(/^[A-Z]{2}$/)
  country!: string;

  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  @MaxLength(COMMUNITY_SLUG_MAX_LENGTH)
  communitySlug!: string;
}
