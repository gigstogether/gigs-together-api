import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  NotImplementedException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { TestingModule } from '@nestjs/testing';
import { CountryService } from '../country/country.service';
import { LocalityNameConflictError } from './locality.errors';
import { LocalityService } from './locality.service';
import { LOCALITY_REPOSITORY } from './repositories/locality.repository';

const LOCALITY_ID = '690a1fdb17f0a7771e9c1c32';
const COUNTRY_ISO = 'ES';
const LOCALITY = {
  id: LOCALITY_ID,
  countryIso: COUNTRY_ISO,
  name: 'Barcelona',
  qualifier: 'Barcelona province',
  aliases: ['Barna', 'BCN'],
  timeZone: 'Europe/Madrid',
};

describe('LocalityService', () => {
  let service: LocalityService;

  const createMock = vi.fn();
  const findByIdMock = vi.fn();
  const findByIdsMock = vi.fn();
  const findMock = vi.fn();
  const updateMock = vi.fn();
  const deleteByIdMock = vi.fn();
  const hasCountryMock = vi.fn();

  beforeEach(async () => {
    vi.clearAllMocks();
    hasCountryMock.mockReturnValue(true);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LocalityService,
        {
          provide: LOCALITY_REPOSITORY,
          useValue: {
            create: createMock,
            findById: findByIdMock,
            findByIds: findByIdsMock,
            find: findMock,
            update: updateMock,
            deleteById: deleteByIdMock,
          },
        },
        {
          provide: CountryService,
          useValue: { hasCountry: hasCountryMock },
        },
      ],
    }).compile();

    service = module.get<LocalityService>(LocalityService);
  });

  it('should create a normalized Locality for an existing Country', async () => {
    createMock.mockResolvedValue(LOCALITY);

    await expect(
      service.createLocality({
        countryIso: COUNTRY_ISO,
        name: ' Barcelona ',
        qualifier: ' Barcelona province ',
        aliases: [' Barna ', ' BCN '],
        timeZone: ' Europe/Madrid ',
      }),
    ).resolves.toEqual(LOCALITY);

    expect(hasCountryMock).toHaveBeenCalledWith(COUNTRY_ISO);
    expect(createMock).toHaveBeenCalledWith({
      countryIso: COUNTRY_ISO,
      name: 'Barcelona',
      qualifier: 'Barcelona province',
      aliases: ['Barna', 'BCN'],
      timeZone: 'Europe/Madrid',
    });
  });

  it.each(['Barcelona', ' barCELona ', 'Bárcelona', 'B.C.N.'])(
    'should find a unique Locality by its name or alias when the query is %j',
    async (name) => {
      findMock.mockResolvedValueOnce([LOCALITY]);

      await expect(
        service.findUniqueLocalityByName({ countryIso: ' es ', name }),
      ).resolves.toEqual(LOCALITY);
      expect(findMock).toHaveBeenCalledWith({ countryIso: 'ES' });
    },
  );

  it.each(['', '   ', '...'])(
    'should skip Locality lookup when the name has no search characters: %j',
    async (name) => {
      await expect(
        service.findUniqueLocalityByName({ countryIso: 'ES', name }),
      ).resolves.toBeNull();
      expect(findMock).not.toHaveBeenCalled();
    },
  );

  it('should return no Locality match when the Country is unsupported', async () => {
    hasCountryMock.mockReturnValueOnce(false);

    await expect(
      service.findUniqueLocalityByName({ countryIso: 'XX', name: 'Barcelona' }),
    ).resolves.toBeNull();
    expect(findMock).not.toHaveBeenCalled();
  });

  it('should return no Locality match when the name is absent from the country catalog', async () => {
    findMock.mockResolvedValueOnce([LOCALITY]);

    await expect(
      service.findUniqueLocalityByName({ countryIso: 'ES', name: 'Madrid' }),
    ).resolves.toBeNull();
  });

  it('should return no Locality match when multiple Localities share a name or alias', async () => {
    findMock.mockResolvedValueOnce([
      LOCALITY,
      {
        ...LOCALITY,
        id: 'other-locality',
        name: 'Other city',
        aliases: ['Barcelona'],
      },
    ]);

    await expect(
      service.findUniqueLocalityByName({ countryIso: 'ES', name: 'Barcelona' }),
    ).resolves.toBeNull();
  });

  it('should propagate a Locality catalog failure instead of treating it as no match', async () => {
    const failure = new Error('Locality catalog unavailable');
    findMock.mockRejectedValueOnce(failure);

    await expect(
      service.findUniqueLocalityByName({ countryIso: 'ES', name: 'Barcelona' }),
    ).rejects.toBe(failure);
  });

  it('should return requested Localities in id order', async () => {
    const secondLocality = {
      ...LOCALITY,
      id: '690a1fdb17f0a7771e9c1c33',
      name: 'Girona',
    };
    findByIdsMock.mockResolvedValue([LOCALITY, secondLocality]);

    await expect(
      service.getLocalitiesByIds([secondLocality.id, LOCALITY_ID]),
    ).resolves.toEqual([secondLocality, LOCALITY]);
    expect(findByIdsMock).toHaveBeenCalledWith([
      secondLocality.id,
      LOCALITY_ID,
    ]);
  });

  it('should preserve repeated Locality ids in the result', async () => {
    findByIdsMock.mockResolvedValue([LOCALITY]);

    await expect(
      service.getLocalitiesByIds([LOCALITY_ID, LOCALITY_ID]),
    ).resolves.toEqual([LOCALITY, LOCALITY]);
  });

  it('should reject a missing Locality from an id batch', async () => {
    findByIdsMock.mockResolvedValue([LOCALITY]);

    await expect(
      service.getLocalitiesByIds([LOCALITY_ID, '690a1fdb17f0a7771e9c1c33']),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('should reject a Locality for an unknown Country', async () => {
    hasCountryMock.mockReturnValue(false);

    await expect(
      service.createLocality({
        countryIso: COUNTRY_ISO,
        name: 'Barcelona',
        aliases: [],
        timeZone: 'Europe/Madrid',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(createMock).not.toHaveBeenCalled();
  });

  it('should reject an invalid time zone', async () => {
    await expect(
      service.createLocality({
        countryIso: COUNTRY_ISO,
        name: 'Barcelona',
        aliases: [],
        timeZone: 'Europe/Invalid',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(hasCountryMock).not.toHaveBeenCalled();
  });

  it('should translate a repository name conflict', async () => {
    createMock.mockRejectedValue(new LocalityNameConflictError());

    await expect(
      service.createLocality({
        countryIso: COUNTRY_ISO,
        name: 'Barcelona',
        aliases: [],
        timeZone: 'Europe/Madrid',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('should return a Locality by id', async () => {
    findByIdMock.mockResolvedValue(LOCALITY);

    await expect(service.getLocalityById(LOCALITY_ID)).resolves.toEqual(
      LOCALITY,
    );
    expect(findByIdMock).toHaveBeenCalledWith(LOCALITY_ID);
  });

  it('should reject an unknown Locality id', async () => {
    findByIdMock.mockResolvedValue(null);

    await expect(service.getLocalityById(LOCALITY_ID)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('should report whether a Locality exists', async () => {
    findByIdMock.mockResolvedValue(LOCALITY);

    await expect(service.hasLocality(LOCALITY_ID)).resolves.toBe(true);
  });

  it('should reject a stored Locality with an unknown Country', async () => {
    findByIdMock.mockResolvedValue(LOCALITY);
    hasCountryMock.mockReturnValue(false);

    await expect(service.getLocalityById(LOCALITY_ID)).rejects.toThrow(
      'Locality countryIso "' +
        COUNTRY_ISO +
        '" must be a supported ISO 3166-1 alpha-2 code',
    );
  });

  it('should forward a supported Country filter', async () => {
    findMock.mockResolvedValue([LOCALITY]);

    await expect(
      service.findLocalities({ countryIso: COUNTRY_ISO }),
    ).resolves.toEqual([LOCALITY]);
    expect(findMock).toHaveBeenCalledWith({
      countryIso: COUNTRY_ISO,
    });
  });

  it('should update the time zone while retaining other fields', async () => {
    findByIdMock.mockResolvedValue(LOCALITY);
    updateMock.mockResolvedValue({
      ...LOCALITY,
      timeZone: 'Europe/Paris',
    });

    await expect(
      service.updateLocality({
        id: LOCALITY_ID,
        timeZone: ' Europe/Paris ',
      }),
    ).resolves.toEqual({ ...LOCALITY, timeZone: 'Europe/Paris' });
    expect(updateMock).toHaveBeenCalledWith({
      id: LOCALITY_ID,
      name: 'Barcelona',
      qualifier: 'Barcelona province',
      aliases: ['Barna', 'BCN'],
      timeZone: 'Europe/Paris',
    });
  });

  it('should clear an existing qualifier', async () => {
    findByIdMock.mockResolvedValue(LOCALITY);
    const localityWithoutQualifier = {
      id: LOCALITY.id,
      countryIso: LOCALITY.countryIso,
      name: LOCALITY.name,
      aliases: LOCALITY.aliases,
      timeZone: LOCALITY.timeZone,
    };
    updateMock.mockResolvedValue(localityWithoutQualifier);

    await expect(
      service.updateLocality({
        id: LOCALITY_ID,
        qualifier: null,
      }),
    ).resolves.toEqual(localityWithoutQualifier);
    expect(updateMock).toHaveBeenCalledWith({
      id: LOCALITY_ID,
      name: 'Barcelona',
      aliases: ['Barna', 'BCN'],
      timeZone: 'Europe/Madrid',
    });
  });

  it('should reject an empty update', async () => {
    await expect(
      service.updateLocality({ id: LOCALITY_ID }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(findByIdMock).not.toHaveBeenCalled();
  });

  it('should report that deletion is not implemented when requested', async () => {
    const deletion = service.deleteLocality(LOCALITY_ID);

    await expect(deletion).rejects.toBeInstanceOf(NotImplementedException);
    await expect(deletion).rejects.toMatchObject({
      message: 'Locality deletion is not implemented yet',
      status: 501,
    });
  });

  it('should leave stored Localities unchanged when deletion is requested', async () => {
    deleteByIdMock.mockResolvedValue(true);

    await expect(service.deleteLocality(LOCALITY_ID)).rejects.toBeInstanceOf(
      NotImplementedException,
    );
    expect(deleteByIdMock).not.toHaveBeenCalled();
    expect(findByIdMock).not.toHaveBeenCalled();
  });
});
