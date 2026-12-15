import { isValidVenueNameList } from '@modules/location/venue/venue.validators';

export const GIG_CANDIDATE_VENUE_MAX_COUNT = 20;

export function isValidSuggestedVenueNames(value: unknown): value is string[] {
  return (
    isValidVenueNameList(value) &&
    value.length > 0 &&
    value.length <= GIG_CANDIDATE_VENUE_MAX_COUNT
  );
}
