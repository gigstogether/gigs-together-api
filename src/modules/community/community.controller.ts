import { Controller, Get, Version } from '@nestjs/common';
import { CommunityService } from './community.service';
import {
  mapV1CommunityListResponse,
  mapV2CommunityListResponse,
} from './community.mapper';
import type { V1CommunityListResponseBody } from './types/requests/v1-community-list-response';
import type { V2CommunityListResponseBody } from './types/requests/v2-community-list-response';

@Controller('communities')
export class CommunityController {
  constructor(private readonly communityService: CommunityService) {}

  /**
   * Backward compatibility for deployed clients with a strict V1 catalog parser.
   * New clients use V2; remove V1 after those older deployments are retired.
   */
  @Version('1')
  @Get()
  async getCommunitiesV1(): Promise<V1CommunityListResponseBody> {
    const communities = await this.communityService.findActive();

    return mapV1CommunityListResponse(communities);
  }

  @Version('2')
  @Get()
  async getCommunitiesV2(): Promise<V2CommunityListResponseBody> {
    const communities = await this.communityService.findActiveWithGeography();
    return mapV2CommunityListResponse(communities);
  }
}
