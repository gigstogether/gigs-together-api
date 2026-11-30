import { mapV1LocalityListItemResponse } from '@modules/location/locality/locality.mapper';
import type { CommunityWithDefaultLocality } from './community.service';
import type {
  V2CommunityListItemResponseBody,
  V2CommunityListResponseBody,
  V2CommunityDetailsResponseBody,
} from './types/requests/v2-community-list-response';

const COMMUNITY_NAME_TRANSLATION_NAMESPACE = 'community';

export function mapV2CommunityDetailsResponse(
  community: CommunityWithDefaultLocality,
): V2CommunityDetailsResponseBody {
  return {
    ...mapV2CommunityListItemResponse(community),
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
