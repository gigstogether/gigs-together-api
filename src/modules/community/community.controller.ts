import { Controller, Get, Param, Version } from '@nestjs/common';
import { CommunityService } from './community.service';
import {
  mapV2CommunityListResponse,
  mapV1CommunityDetailsResponse,
} from './community.mapper';
import type { V2CommunityListResponseBody } from './types/requests/v2-community-list-response';
import type { V1CommunityDetailsResponseBody } from './types/requests/v1-community-details-response';
import { V1CommunityRouteParamsDto } from './types/requests/v1-community-route-request';

@Controller('communities')
export class CommunityController {
  constructor(private readonly communityService: CommunityService) {}

  @Version('2')
  @Get()
  async getCommunitiesV2(): Promise<V2CommunityListResponseBody> {
    const communities = await this.communityService.findActiveWithGeography();
    return mapV2CommunityListResponse(communities);
  }

  @Version('1')
  @Get(':country/:communitySlug')
  async getCommunityByRouteV1(
    @Param() params: V1CommunityRouteParamsDto,
  ): Promise<V1CommunityDetailsResponseBody> {
    const community = await this.communityService.getByRouteWithGeography({
      countryIso: params.country,
      communitySlug: params.communitySlug,
    });
    return mapV1CommunityDetailsResponse(community);
  }
}
