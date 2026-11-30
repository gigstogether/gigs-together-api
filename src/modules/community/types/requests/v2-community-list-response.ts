import type { V1LocalityListItemResponseBody } from '@modules/location/locality/types/requests/v1-locality-list-response';

export interface V2CommunityListItemResponseBody {
  id: string;
  countryIso: string;
  slug: string;
  nameTranslationKey: string;
  timeZone: string;
  defaultLocality: V1LocalityListItemResponseBody;
  coverageLocalityIds: string[];
}

export interface V2CommunityListResponseBody {
  nameTranslationNamespace: 'community';
  communities: V2CommunityListItemResponseBody[];
}

export interface V2CommunityDetailsResponseBody extends V2CommunityListItemResponseBody {
  isActive: boolean;
}
