import type { Venue } from './types/venue.types';
import type { V1VenueListItemResponseBody } from './types/requests/v1-venue-list-response';

export function mapV1VenueListItemResponse(
  venue: Venue,
): V1VenueListItemResponseBody {
  return {
    id: venue.id,
    name: venue.name,
    aliases: venue.aliases,
  };
}
