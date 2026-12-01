import { mapV1LocalityListItemResponse } from '@modules/location/locality/locality.mapper';
import type { CommunityWithDefaultLocality } from './community.service';
import type {
  V2CommunityListItemResponseBody,
  V2CommunityListResponseBody,
} from './types/requests/v2-community-list-response';
import type { V1CommunityDetailsResponseBody } from './types/requests/v1-community-details-response';

const COMMUNITY_NAME_TRANSLATION_NAMESPACE = 'community';

export function mapV1CommunityDetailsResponse(
  community: CommunityWithDefaultLocality,
): V1CommunityDetailsResponseBody {
  return {
    id: community.id,
    countryIso: community.countryIso,
    slug: community.slug,
    nameTranslationKey: community.nameTranslationKey,
    timeZone: community.timeZone,
    defaultLocality: mapV1LocalityListItemResponse(community.defaultLocality),
    coverageLocalityIds: community.coverageLocalityIds,
    isActive: community.isActive,
  };
}

export function mapV2CommunityListResponse(
  communities: CommunityWithDefaultLocality[],
): V2CommunityListResponseBody {
  return {
    nameTranslationNamespace: COMMUNITY_NAME_TRANSLATION_NAMESPACE,
    communities: communities.map(mapV2CommunityListItemResponse),
  };
}

function mapV2CommunityListItemResponse(
  community: CommunityWithDefaultLocality,
): V2CommunityListItemResponseBody {
  return {
    id: community.id,
    countryIso: community.countryIso,
    slug: community.slug,
    nameTranslationKey: community.nameTranslationKey,
    timeZone: community.timeZone,
    defaultLocality: mapV1LocalityListItemResponse(community.defaultLocality),
    coverageLocalityIds: community.coverageLocalityIds,
  };
}
