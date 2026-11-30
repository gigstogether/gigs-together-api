import { Controller, Get, Param, Version } from '@nestjs/common';
import { CommunityService } from './community.service';
import {
  mapV2CommunityListResponse,
  mapV2CommunityDetailsResponse,
} from './community.mapper';
import type {
  V2CommunityListResponseBody,
  V2CommunityDetailsResponseBody,
} from './types/requests/v2-community-list-response';
import { V2CommunityRouteParamsDto } from './types/requests/v2-community-route-request';

@Controller('communities')
export class CommunityController {
  constructor(private readonly communityService: CommunityService) {}

  @Version('2')
  @Get()
  async getCommunitiesV2(): Promise<V2CommunityListResponseBody> {
    const communities = await this.communityService.findActiveWithGeography();
    return mapV2CommunityListResponse(communities);
  }

  @Version('2')
  @Get(':country/:communitySlug')
  async getCommunityByRouteV2(
    @Param() params: V2CommunityRouteParamsDto,
  ): Promise<V2CommunityDetailsResponseBody> {
    const community = await this.communityService.getByRouteWithGeography({
      countryIso: params.country,
      communitySlug: params.communitySlug,
    });
    return mapV2CommunityDetailsResponse(community);
  }
}
