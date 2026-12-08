import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { TestingModule } from '@nestjs/testing';
import { LocalityService } from '../locality/locality.service';
import { VenueNameConflictError } from './venue.errors';
import { VenueService } from './venue.service';
import { VENUE_REPOSITORY } from './repositories/venue.repository';
import type { FindVenuesParams } from './repositories/venue.repository';

const VENUE_ID = '690a1fdb17f0a7771e9c1c33';
const LOCALITY_ID = '690a1fdb17f0a7771e9c1c32';
const VENUE = {
  id: VENUE_ID,
  localityId: LOCALITY_ID,
  name: 'Sala Apolo',
  aliases: ['Apolo'],
  isActive: true,
};
const SECOND_VENUE_ID = '690a1fdb17f0a7771e9c1c34';
const SECOND_VENUE = {
  ...VENUE,
  id: SECOND_VENUE_ID,
  name: 'Paral·lel 62',
};
const LOCALITY = {
  id: LOCALITY_ID,
  countryIso: 'ES',
  name: 'Barcelona',
  qualifier: 'Barcelona province',
  aliases: ['Barna'],
  timeZone: 'Europe/Madrid',
};

describe('VenueService', () => {
  let service: VenueService;

  const createMock = vi.fn();
  const findByIdMock = vi.fn();
  const findByIdsMock = vi.fn();
  const findMock = vi.fn();
  const updateMock = vi.fn();
  const deleteByIdMock = vi.fn();
  const hasLocalityMock = vi.fn();
  const getLocalityByIdMock = vi.fn();
  const getLocalitiesByIdsMock = vi.fn();

  beforeEach(async () => {
    vi.clearAllMocks();
    hasLocalityMock.mockResolvedValue(true);
    getLocalityByIdMock.mockResolvedValue(LOCALITY);
    getLocalitiesByIdsMock.mockResolvedValue([LOCALITY]);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        VenueService,
        {
          provide: VENUE_REPOSITORY,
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
          provide: LocalityService,
          useValue: {
            hasLocality: hasLocalityMock,
            getLocalityById: getLocalityByIdMock,
            getLocalitiesByIds: getLocalitiesByIdsMock,
          },
        },
      ],
    }).compile();

    service = module.get<VenueService>(VenueService);
  });

  it('should create a normalized Venue for an existing Locality', async () => {
    createMock.mockResolvedValue(VENUE);

    await expect(
      service.createVenue({
        localityId: LOCALITY_ID,
        name: ' Sala Apolo ',
        aliases: [' Apolo '],
        isActive: true,
      }),
    ).resolves.toEqual(VENUE);
    expect(hasLocalityMock).toHaveBeenCalledWith(LOCALITY_ID);
    expect(createMock).toHaveBeenCalledWith({
      localityId: LOCALITY_ID,
      name: 'Sala Apolo',
      aliases: ['Apolo'],
      isActive: true,
    });
  });

  it.each(['Sala Apolo', ' sáLA apólo ', 'A.P.O.L.O.'])(
    'should find a unique active Venue by its name or alias when the query is %j',
    async (name) => {
      findMock.mockResolvedValueOnce([VENUE]);

      await expect(
        service.findUniqueActiveVenueByName({ localityId: LOCALITY_ID, name }),
      ).resolves.toEqual(VENUE);
      expect(findMock).toHaveBeenCalledWith({
        localityId: LOCALITY_ID,
        isActive: true,
      });
    },
  );

  it.each(['', '   ', '...'])(
    'should skip Venue lookup when the name has no search characters: %j',
    async (name) => {
      await expect(
        service.findUniqueActiveVenueByName({ localityId: LOCALITY_ID, name }),
      ).resolves.toBeNull();
      expect(findMock).not.toHaveBeenCalled();
    },
  );

  it('should return no Venue match when the name is absent from the Locality catalog', async () => {
    findMock.mockResolvedValueOnce([VENUE]);

    await expect(
      service.findUniqueActiveVenueByName({
        localityId: LOCALITY_ID,
        name: 'Razzmatazz',
      }),
    ).resolves.toBeNull();
  });

  it('should exclude inactive Venues and Venues from another Locality when matching names', async () => {
    const storedVenues = [
      { ...VENUE, isActive: false },
      { ...VENUE, id: 'other-venue', localityId: 'other-locality' },
    ];
    findMock.mockImplementationOnce((params: FindVenuesParams) =>
      Promise.resolve(
        storedVenues.filter(
          (venue) =>
            (params.localityId === undefined ||
              venue.localityId === params.localityId) &&
            (params.isActive === undefined ||
              venue.isActive === params.isActive),
        ),
      ),
    );

    await expect(
      service.findUniqueActiveVenueByName({
        localityId: LOCALITY_ID,
        name: 'Sala Apolo',
      }),
    ).resolves.toBeNull();
  });

  it('should return no Venue match when multiple active Venues share a name or alias', async () => {
    findMock.mockResolvedValueOnce([
      VENUE,
      { ...SECOND_VENUE, aliases: ['Sala Apolo'] },
    ]);

    await expect(
      service.findUniqueActiveVenueByName({
        localityId: LOCALITY_ID,
        name: 'Sala Apolo',
      }),
    ).resolves.toBeNull();
  });

  it('should propagate a Venue catalog failure instead of treating it as no match', async () => {
    const failure = new Error('Venue catalog unavailable');
    findMock.mockRejectedValueOnce(failure);

    await expect(
      service.findUniqueActiveVenueByName({
        localityId: LOCALITY_ID,
        name: 'Sala Apolo',
      }),
    ).rejects.toBe(failure);
  });

  it('should reject a Venue for an unknown Locality', async () => {
    hasLocalityMock.mockResolvedValue(false);

    await expect(
      service.createVenue({
        localityId: LOCALITY_ID,
        name: 'Sala Apolo',
        aliases: [],
        isActive: true,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(createMock).not.toHaveBeenCalled();
  });

  it('should reject an alias equal to the canonical name', async () => {
    await expect(
      service.createVenue({
        localityId: LOCALITY_ID,
        name: 'Sala Apolo',
        aliases: ['SALA APOLO'],
        isActive: true,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(hasLocalityMock).not.toHaveBeenCalled();
  });

  it('should translate a repository name conflict', async () => {
    createMock.mockRejectedValue(new VenueNameConflictError());

    await expect(
      service.createVenue({
        localityId: LOCALITY_ID,
        name: 'Sala Apolo',
        aliases: [],
        isActive: true,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('should return a Venue by id', async () => {
    findByIdMock.mockResolvedValue(VENUE);

    await expect(service.getVenueById(VENUE_ID)).resolves.toEqual(VENUE);
    expect(findByIdMock).toHaveBeenCalledWith(VENUE_ID);
  });

  it('should reject an unknown Venue id', async () => {
    findByIdMock.mockResolvedValue(null);

    await expect(service.getVenueById(VENUE_ID)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('should reject a stored Venue with an unknown Locality', async () => {
    findByIdMock.mockResolvedValue(VENUE);
    hasLocalityMock.mockResolvedValue(false);

    await expect(service.getVenueById(VENUE_ID)).rejects.toThrow(
      'Venue localityId "' +
        LOCALITY_ID +
        '" must reference an existing Locality',
    );
  });

  it('should forward Locality and active-state filters', async () => {
    findMock.mockResolvedValue([VENUE]);

    await expect(
      service.findVenues({
        localityId: LOCALITY_ID,
        isActive: true,
      }),
    ).resolves.toEqual([VENUE]);
    expect(findMock).toHaveBeenCalledWith({
      localityId: LOCALITY_ID,
      isActive: true,
    });
  });

  it('should return only active Venue options for one Locality', async () => {
    findMock.mockResolvedValue([VENUE]);

    await expect(service.getActiveVenueCatalog(LOCALITY_ID)).resolves.toEqual({
      locality: LOCALITY,
      venues: [VENUE],
    });
    expect(getLocalityByIdMock).toHaveBeenCalledWith(LOCALITY_ID);
    expect(findMock).toHaveBeenCalledWith({
      localityId: LOCALITY_ID,
      isActive: true,
    });
  });

  it('should return unique active Venues from one Locality in request order', async () => {
    findByIdsMock.mockResolvedValue([VENUE, SECOND_VENUE]);

    await expect(
      service.getActiveVenueSelection([SECOND_VENUE_ID, VENUE_ID]),
    ).resolves.toEqual({
      locality: LOCALITY,
      venues: [SECOND_VENUE, VENUE],
    });
    expect(findByIdsMock).toHaveBeenCalledWith([SECOND_VENUE_ID, VENUE_ID]);
    expect(getLocalityByIdMock).toHaveBeenCalledWith(LOCALITY_ID);
    expect(getLocalitiesByIdsMock).not.toHaveBeenCalled();
  });

  it('should reject Venue selections containing an inactive Venue', async () => {
    findByIdsMock.mockResolvedValue([{ ...VENUE, isActive: false }]);

    await expect(
      service.getActiveVenueSelection([VENUE_ID]),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(getLocalitiesByIdsMock).not.toHaveBeenCalled();
  });

  it('should reject Venue selections spanning multiple Localities', async () => {
    findByIdsMock.mockResolvedValue([
      VENUE,
      { ...SECOND_VENUE, localityId: '690a1fdb17f0a7771e9c1c35' },
    ]);

    await expect(
      service.getActiveVenueSelection([VENUE_ID, SECOND_VENUE_ID]),
    ).rejects.toThrow('All assigned Venues must belong to the same Locality');
    expect(getLocalitiesByIdsMock).not.toHaveBeenCalled();
  });

  it('should reject Venue selections containing duplicate ids', async () => {
    await expect(
      service.getActiveVenueSelection([VENUE_ID, VENUE_ID.toUpperCase()]),
    ).rejects.toThrow('venueIds must not contain duplicates');
    expect(findByIdsMock).not.toHaveBeenCalled();
  });

  it('should reject Venue selections referencing a missing Venue', async () => {
    findByIdsMock.mockResolvedValue([VENUE]);

    await expect(
      service.getActiveVenueSelection([VENUE_ID, SECOND_VENUE_ID]),
    ).rejects.toThrow('venueIds must reference existing Venues');
    expect(getLocalitiesByIdsMock).not.toHaveBeenCalled();
  });

  it('should batch stored Venue selections and allow inactive historical Venues', async () => {
    findByIdsMock.mockResolvedValue([
      { ...VENUE, isActive: false },
      SECOND_VENUE,
    ]);
    getLocalitiesByIdsMock.mockResolvedValue([LOCALITY, LOCALITY]);

    await expect(
      service.getVenueSelections([[VENUE_ID], [SECOND_VENUE_ID, VENUE_ID]]),
    ).resolves.toEqual([
      { locality: LOCALITY, venues: [{ ...VENUE, isActive: false }] },
      {
        locality: LOCALITY,
        venues: [SECOND_VENUE, { ...VENUE, isActive: false }],
      },
    ]);
    expect(findByIdsMock).toHaveBeenCalledOnce();
    expect(findByIdsMock).toHaveBeenCalledWith([VENUE_ID, SECOND_VENUE_ID]);
    expect(getLocalitiesByIdsMock).toHaveBeenCalledOnce();
    expect(getLocalitiesByIdsMock).toHaveBeenCalledWith([
      LOCALITY_ID,
      LOCALITY_ID,
    ]);
  });

  it('should retain an inactive Venue already assigned during an update', async () => {
    const inactiveVenue = { ...VENUE, isActive: false };
    findByIdsMock.mockResolvedValue([inactiveVenue]);

    await expect(
      service.getVenueSelectionForUpdate([VENUE_ID], [VENUE_ID]),
    ).resolves.toEqual({ locality: LOCALITY, venues: [inactiveVenue] });
  });

  it('should reject assigning a new inactive Venue during an update', async () => {
    findByIdsMock.mockResolvedValue([{ ...VENUE, isActive: false }]);

    await expect(
      service.getVenueSelectionForUpdate([VENUE_ID], []),
    ).rejects.toThrow('New venueIds must reference active Venues');
  });

  it('should return no Venue selections when no Venue id groups are provided', async () => {
    await expect(service.getVenueSelections([])).resolves.toEqual([]);
    expect(findByIdsMock).not.toHaveBeenCalled();
    expect(getLocalitiesByIdsMock).not.toHaveBeenCalled();
  });

  it('should report an invalid stored Venue selection as an internal validation error', async () => {
    findByIdsMock.mockResolvedValue([]);

    await expect(
      service.getVenueSelections([[VENUE_ID]]),
    ).rejects.toMatchObject({
      name: 'VenueSelectionValidationError',
      message: 'venueIds must reference existing Venues',
    });
  });

  it('should deactivate a Venue while retaining its names', async () => {
    findByIdMock.mockResolvedValue(VENUE);
    updateMock.mockResolvedValue({ ...VENUE, isActive: false });

    await expect(
      service.updateVenue({ id: VENUE_ID, isActive: false }),
    ).resolves.toEqual({ ...VENUE, isActive: false });
    expect(updateMock).toHaveBeenCalledWith({
      id: VENUE_ID,
      name: 'Sala Apolo',
      aliases: ['Apolo'],
      isActive: false,
    });
  });

  it('should reject an empty update', async () => {
    await expect(service.updateVenue({ id: VENUE_ID })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(findByIdMock).not.toHaveBeenCalled();
  });

  it('should delete an existing Venue', async () => {
    deleteByIdMock.mockResolvedValue(true);

    await expect(service.deleteVenue(VENUE_ID)).resolves.toBeUndefined();
    expect(deleteByIdMock).toHaveBeenCalledWith(VENUE_ID);
  });
});
