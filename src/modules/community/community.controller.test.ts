import { PATH_METADATA } from '@nestjs/common/constants';
import { Test } from '@nestjs/testing';
import type { TestingModule } from '@nestjs/testing';
import { CommunityService } from './community.service';
import { CommunityController } from './community.controller';
import { NotFoundException } from '@nestjs/common';
import { COMMUNITY_REPOSITORY } from './repositories/community.repository';
import { CountryService } from '@modules/location/country/country.service';
import { LocalityService } from '@modules/location/locality/locality.service';
import { LOCALITY_REPOSITORY } from '@modules/location/locality/repositories/locality.repository';
import { TranslationService } from '@modules/translation/translation.service';

const COMMUNITY = {
  id: '690a1fdb17f0a7771e9c1c21',
  countryIso: 'ES',
  slug: 'barcelona',
  nameTranslationKey: 'barcelona.name',
  timeZone: 'Europe/Madrid',
  isActive: true,
  defaultLocalityId: '507f1f77bcf86cd799439044',
  coverageLocalityIds: ['507f1f77bcf86cd799439044'],
};
const LOCALITY = {
  id: COMMUNITY.defaultLocalityId,
  countryIso: 'ES',
  name: 'Barcelona',
  qualifier: 'Catalonia',
  aliases: ['BCN'],
  timeZone: 'Europe/Madrid',
};

describe('CommunityController', () => {
  let controller: CommunityController;

  const findActiveMock = vi.fn();
  const findLocalitiesMock = vi.fn();

  beforeEach(async () => {
    findActiveMock.mockReset();
    findLocalitiesMock.mockReset().mockResolvedValue([LOCALITY]);

    const module: TestingModule = await Test.createTestingModule({
      controllers: [CommunityController],
      providers: [
        CommunityService,
        CountryService,
        LocalityService,
        {
          provide: COMMUNITY_REPOSITORY,
          useValue: { findActive: findActiveMock },
        },
        {
          provide: LOCALITY_REPOSITORY,
          useValue: { findByIds: findLocalitiesMock },
        },
        { provide: TranslationService, useValue: { findRecord: vi.fn() } },
      ],
    }).compile();

    controller = module.get<CommunityController>(CommunityController);
  });

  it('should expose the plural Communities resource route', () => {
    expect(Reflect.getMetadata(PATH_METADATA, CommunityController)).toBe(
      'communities',
    );
  });

  it('should expose active Communities through the v2 response contract', async () => {
    findActiveMock.mockResolvedValue([COMMUNITY]);

    await expect(controller.getCommunitiesV2()).resolves.toEqual({
      nameTranslationNamespace: 'community',
      communities: [
        {
          id: '690a1fdb17f0a7771e9c1c21',
          countryIso: 'ES',
          slug: 'barcelona',
          nameTranslationKey: 'barcelona.name',
          timeZone: 'Europe/Madrid',
          defaultLocality: {
            id: LOCALITY.id,
            countryIso: 'ES',
            name: 'Barcelona',
            qualifier: 'Catalonia',
            timeZone: 'Europe/Madrid',
          },
          coverageLocalityIds: COMMUNITY.coverageLocalityIds,
        },
      ],
    });
    expect(findActiveMock).toHaveBeenCalledOnce();
  });

  it('should retain the V1 wire contract for existing clients without loading geography', async () => {
    findActiveMock.mockResolvedValue([COMMUNITY]);
    await expect(controller.getCommunitiesV1()).resolves.toEqual({
      nameTranslationNamespace: 'community',
      communities: [
        {
          id: COMMUNITY.id,
          countryIso: COMMUNITY.countryIso,
          slug: COMMUNITY.slug,
          nameTranslationKey: COMMUNITY.nameTranslationKey,
          timeZone: COMMUNITY.timeZone,
        },
      ],
    });
    expect(findLocalitiesMock).not.toHaveBeenCalled();
  });

  it('should load shared defaults in one batch when returning several Communities', async () => {
    findActiveMock.mockResolvedValue([
      COMMUNITY,
      { ...COMMUNITY, id: 'other-community', slug: 'other' },
    ]);
    const result = await controller.getCommunitiesV2();
    expect(
      result.communities.map((community) => community.defaultLocality.id),
    ).toEqual([LOCALITY.id, LOCALITY.id]);
    expect(findLocalitiesMock).toHaveBeenCalledExactlyOnceWith([LOCALITY.id]);
  });

  it('should avoid Locality reads when no active Communities exist', async () => {
    findActiveMock.mockResolvedValue([]);
    await expect(controller.getCommunitiesV2()).resolves.toEqual({
      nameTranslationNamespace: 'community',
      communities: [],
    });
    expect(findLocalitiesMock).not.toHaveBeenCalled();
  });

  it('should reject a dangling default Locality instead of returning an incomplete Community', async () => {
    findActiveMock.mockResolvedValue([COMMUNITY]);
    findLocalitiesMock.mockResolvedValue([]);
    const request = controller.getCommunitiesV2();
    await expect(request).rejects.toBeInstanceOf(NotFoundException);
    await expect(request).rejects.toThrow('does not exist');
  });
});
