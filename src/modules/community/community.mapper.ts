import { mapV1LocalityListItemResponse } from '@modules/location/locality/locality.mapper';
import type { CommunityWithDefaultLocality } from './community.service';
import type { Community } from './types/community.types';
import type {
  V1CommunityListItemResponseBody,
  V1CommunityListResponseBody,
} from './types/requests/v1-community-list-response';
import type {
  V2CommunityListItemResponseBody,
  V2CommunityListResponseBody,
} from './types/requests/v2-community-list-response';

const COMMUNITY_NAME_TRANSLATION_NAMESPACE = 'community';

export function mapV1CommunityListResponse(
  communities: readonly Community[],
): V1CommunityListResponseBody {
  return {
    nameTranslationNamespace: COMMUNITY_NAME_TRANSLATION_NAMESPACE,
    communities: communities.map(mapV1CommunityListItemResponse),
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

function mapV1CommunityListItemResponse(
  community: Community,
): V1CommunityListItemResponseBody {
  return {
    id: community.id,
    countryIso: community.countryIso,
    slug: community.slug,
    nameTranslationKey: community.nameTranslationKey,
    timeZone: community.timeZone,
  };
}

function mapV2CommunityListItemResponse(
  community: CommunityWithDefaultLocality,
): V2CommunityListItemResponseBody {
  return {
    ...mapV1CommunityListItemResponse(community),
    defaultLocality: mapV1LocalityListItemResponse(community.defaultLocality),
    coverageLocalityIds: community.coverageLocalityIds,
  };
}
