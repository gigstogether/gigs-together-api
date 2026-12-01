import type { V1LocalityListItemResponseBody } from '@modules/location/locality/types/requests/v1-locality-list-response';

export interface V1CommunityDetailsResponseBody {
  id: string;
  countryIso: string;
  slug: string;
  nameTranslationKey: string;
  timeZone: string;
  defaultLocality: V1LocalityListItemResponseBody;
  coverageLocalityIds: string[];
  isActive: boolean;
}
