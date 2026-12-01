import { PATH_METADATA, VERSION_METADATA } from '@nestjs/common/constants';
import { Test } from '@nestjs/testing';
import type { TestingModule } from '@nestjs/testing';
import { CommunityService } from './community.service';
import { CommunityController } from './community.controller';
import {
  BadRequestException,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { V1CommunityRouteParamsDto } from './types/requests/v1-community-route-request';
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
  const findByRouteMock = vi.fn();
  const findLocalityByIdMock = vi.fn();

  beforeEach(async () => {
    findActiveMock.mockReset();
    findLocalitiesMock.mockReset().mockResolvedValue([LOCALITY]);
    findByRouteMock.mockReset().mockResolvedValue(COMMUNITY);
    findLocalityByIdMock.mockReset().mockResolvedValue(LOCALITY);

    const module: TestingModule = await Test.createTestingModule({
      controllers: [CommunityController],
      providers: [
        CommunityService,
        CountryService,
        LocalityService,
        {
          provide: COMMUNITY_REPOSITORY,
          useValue: {
            findActive: findActiveMock,
            findByRoute: findByRouteMock,
          },
        },
        {
          provide: LOCALITY_REPOSITORY,
          useValue: {
            findByIds: findLocalitiesMock,
            findById: findLocalityByIdMock,
          },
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

  it.each([true, false])(
    'should return route details when the Community active state is %s',
    async (isActive) => {
      findByRouteMock.mockResolvedValue({ ...COMMUNITY, isActive });
      const response = await controller.getCommunityByRouteV1({
        country: 'ES',
        communitySlug: 'barcelona',
      });
      expect(response).toEqual({
        id: COMMUNITY.id,
        countryIso: 'ES',
        slug: 'barcelona',
        nameTranslationKey: COMMUNITY.nameTranslationKey,
        timeZone: COMMUNITY.timeZone,
        isActive,
        coverageLocalityIds: COMMUNITY.coverageLocalityIds,
        defaultLocality: {
          id: LOCALITY.id,
          countryIso: 'ES',
          name: 'Barcelona',
          qualifier: 'Catalonia',
          timeZone: LOCALITY.timeZone,
        },
      });
    },
  );

  it('should return not found when the route does not identify a Community', async () => {
    findByRouteMock.mockResolvedValue(null);
    const request = controller.getCommunityByRouteV1({
      country: 'ES',
      communitySlug: 'unknown',
    });
    await expect(request).rejects.toBeInstanceOf(NotFoundException);
    await expect(request).rejects.toThrow('Community does not exist');
    expect(findLocalityByIdMock).not.toHaveBeenCalled();
  });

  it('should normalize route input before looking up the Community', async () => {
    const pipe = new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    });
    const params = await pipe.transform(
      { country: 'es', communitySlug: 'Barcelona' },
      { type: 'param', metatype: V1CommunityRouteParamsDto },
    );
    await controller.getCommunityByRouteV1(params);
    expect(findByRouteMock).toHaveBeenCalledWith({
      countryIso: 'ES',
      communitySlug: 'barcelona',
    });
  });

  it.each([
    { country: 'ESP', communitySlug: 'barcelona' },
    { country: 'ES', communitySlug: 'bad/slug' },
  ])('should reject malformed route parameters', async (params) => {
    const pipe = new ValidationPipe({ transform: true });
    await expect(
      pipe.transform(params, {
        type: 'param',
        metatype: V1CommunityRouteParamsDto,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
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

  it('should use version 1 for route lookup while keeping the catalog on version 2', () => {
    const versions = [
      controller.getCommunitiesV2,
      controller.getCommunityByRouteV1,
    ].map((handler) => Reflect.getMetadata(VERSION_METADATA, handler));

    expect(versions).toEqual(['2', '1']);
  });

  it('should omit the legacy list handler when exposing the public catalog', () => {
    expect(controller).not.toHaveProperty('getCommunitiesV1');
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
