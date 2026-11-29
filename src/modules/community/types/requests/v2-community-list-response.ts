import type { V1LocalityListItemResponseBody } from '@modules/location/locality/types/requests/v1-locality-list-response';
import type { V1CommunityListItemResponseBody } from './v1-community-list-response';

export interface V2CommunityListItemResponseBody extends V1CommunityListItemResponseBody {
  defaultLocality: V1LocalityListItemResponseBody;
  coverageLocalityIds: string[];
}

export interface V2CommunityListResponseBody {
  nameTranslationNamespace: 'community';
  communities: V2CommunityListItemResponseBody[];
}
