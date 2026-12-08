import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  NotImplementedException,
} from '@nestjs/common';
import { CountryService } from '../country/country.service';
import { toGeographicSearchKey } from '../geographic-name.validators';
import { LocalityNameConflictError } from './locality.errors';
import { LOCALITY_REPOSITORY } from './repositories/locality.repository';
import type { LocalityRepository } from './repositories/locality.repository';
import type { Locality } from './types/locality.types';
import {
  isValidLocalityAliases,
  isValidLocalityName,
  isValidLocalityQualifier,
  isValidLocalityTimeZone,
  normalizeLocalityAliases,
  normalizeLocalityName,
  normalizeLocalityQualifier,
  normalizeLocalityTimeZone,
} from './locality.validators';

export interface CreateLocalityParams {
  countryIso: string;
  name: string;
  qualifier?: string;
  aliases: string[];
  timeZone: string;
}

export interface FindLocalitiesParams {
  countryIso?: string;
}

export interface FindLocalityByNameParams {
  countryIso: string;
  name: string;
}

export interface UpdateLocalityParams {
  id: string;
  name?: string;
  qualifier?: string | null;
  aliases?: string[];
  timeZone?: string;
}

@Injectable()
export class LocalityService {
  constructor(
    @Inject(LOCALITY_REPOSITORY)
    private readonly localityRepository: LocalityRepository,
    private readonly countryService: CountryService,
  ) {}

  async createLocality(params: CreateLocalityParams): Promise<Locality> {
    const localityData = this.normalizeLocalityData(
      params.name,
      params.qualifier,
      params.aliases,
      params.timeZone,
    );
    this.requireCountry(params.countryIso);

    try {
      return await this.localityRepository.create({
        countryIso: params.countryIso,
        ...localityData,
      });
    } catch (e) {
      this.throwLocalityWriteError(e);
    }
  }

  async getLocalityById(id: string): Promise<Locality> {
    const locality = await this.localityRepository.findById(id);

    if (!locality) {
      throw new NotFoundException(
        'Locality with id "' + id + '" does not exist',
      );
    }

    this.assertCountriesExist([locality]);

    return locality;
  }

  /**
   * Returns Localities in the same order as the requested ids, preserving
   * repeated ids, and throws when any requested Locality does not exist.
   */
  async getLocalitiesByIds(
    ids: readonly string[],
  ): Promise<readonly Locality[]> {
    if (ids.length === 0) {
      return [];
    }

    const normalizedIds = ids.map((id) => id.toLowerCase());
    const localities = await this.localityRepository.findByIds(normalizedIds);
    const localitiesById = new Map(
      localities.map((locality) => [locality.id.toLowerCase(), locality]),
    );
    const orderedLocalities = normalizedIds.map((id) => {
      const locality = localitiesById.get(id);
      if (!locality) {
        throw new NotFoundException(
          'Locality with id "' + id + '" does not exist',
        );
      }

      return locality;
    });

    this.assertCountriesExist(orderedLocalities);

    return orderedLocalities;
  }

  async hasLocality(id: string): Promise<boolean> {
    const locality = await this.localityRepository.findById(id);

    if (!locality) {
      return false;
    }

    this.assertCountriesExist([locality]);

    return true;
  }

  async findLocalities(
    params: FindLocalitiesParams,
  ): Promise<readonly Locality[]> {
    let countryIso: string | undefined;

    if (params.countryIso !== undefined) {
      this.requireCountry(params.countryIso);
      countryIso = params.countryIso;
    }

    const localities = await this.localityRepository.find({ countryIso });
    this.assertCountriesExist(localities);

    return localities;
  }

  async findUniqueLocalityByName(
    params: FindLocalityByNameParams,
  ): Promise<Locality | null> {
    const countryIso = params.countryIso.trim().toUpperCase();
    const nameKey = toGeographicSearchKey(params.name);
    if (!nameKey || !this.countryService.hasCountry(countryIso)) {
      return null;
    }

    const localities = await this.findLocalities({ countryIso });
    const matches = localities.filter((locality) =>
      [locality.name, ...locality.aliases].some(
        (name) => toGeographicSearchKey(name) === nameKey,
      ),
    );

    return matches.length === 1 ? matches[0] : null;
  }

  async updateLocality(params: UpdateLocalityParams): Promise<Locality> {
    if (
      params.name === undefined &&
      params.qualifier === undefined &&
      params.aliases === undefined &&
      params.timeZone === undefined
    ) {
      throw new BadRequestException(
        'Locality update must include name, qualifier, aliases, or timeZone',
      );
    }

    const existing = await this.getLocalityById(params.id);
    const name = params.name ?? existing.name;
    const qualifier =
      params.qualifier === undefined
        ? existing.qualifier
        : (params.qualifier ?? undefined);
    const aliases = params.aliases ?? existing.aliases;
    const timeZone = params.timeZone ?? existing.timeZone;
    const localityData = this.normalizeLocalityData(
      name,
      qualifier,
      aliases,
      timeZone,
    );

    try {
      const locality = await this.localityRepository.update({
        id: params.id,
        ...localityData,
      });

      if (!locality) {
        throw new NotFoundException(
          'Locality with id "' + params.id + '" does not exist',
        );
      }

      return locality;
    } catch (e) {
      this.throwLocalityWriteError(e);
    }
  }

  deleteLocality(_id: string): Promise<void> {
    // TODO: Implement Locality deletion with Venue and Community reference checks and atomic coverage cleanup.
    return Promise.reject(
      new NotImplementedException('Locality deletion is not implemented yet'),
    );

    // Previous implementation: restore async and VenueRepository injection before enabling.
    // const hasVenues = await this.venueRepository.existsByLocalityId(_id);
    //
    // if (hasVenues) {
    //   throw new ConflictException(
    //     'Locality with id "' + _id + '" is referenced by Venues',
    //   );
    // }
    //
    // const isDeleted = await this.localityRepository.deleteById(_id);
    //
    // if (!isDeleted) {
    //   throw new NotFoundException(
    //     'Locality with id "' + _id + '" does not exist',
    //   );
    // }
  }

  private normalizeLocalityData(
    rawName: string,
    rawQualifier: string | undefined,
    rawAliases: string[],
    rawTimeZone: string,
  ): Pick<Locality, 'name' | 'qualifier' | 'aliases' | 'timeZone'> {
    const name = normalizeLocalityName(rawName);
    const qualifier = normalizeLocalityQualifier(rawQualifier);
    const aliases = normalizeLocalityAliases(rawAliases);
    const timeZone = normalizeLocalityTimeZone(rawTimeZone);

    if (!isValidLocalityName(name)) {
      throw new BadRequestException(
        'Locality name must be a non-empty canonical name',
      );
    }
    if (!isValidLocalityQualifier(qualifier)) {
      throw new BadRequestException(
        'Locality qualifier must be a non-empty canonical name when provided',
      );
    }
    if (!isValidLocalityAliases(name, aliases)) {
      throw new BadRequestException(
        'Locality aliases must be unique non-empty names distinct from the canonical name',
      );
    }
    if (!isValidLocalityTimeZone(timeZone)) {
      throw new BadRequestException(
        'Locality timeZone must be a valid IANA time zone',
      );
    }

    const localityData: Pick<
      Locality,
      'name' | 'qualifier' | 'aliases' | 'timeZone'
    > = {
      name,
      aliases,
      timeZone,
    };

    if (qualifier !== undefined) {
      localityData.qualifier = qualifier;
    }

    return localityData;
  }

  private requireCountry(countryIso: string): void {
    const hasCountry = this.countryService.hasCountry(countryIso);

    if (!hasCountry) {
      throw new BadRequestException(
        'Country ISO code "' + countryIso + '" is not supported',
      );
    }
  }

  private assertCountriesExist(localities: readonly Locality[]): void {
    const countryIsos = new Set(
      localities.map((locality) => locality.countryIso),
    );

    for (const countryIso of countryIsos) {
      const hasCountry = this.countryService.hasCountry(countryIso);
      if (!hasCountry) {
        throw new Error(
          'Locality countryIso "' +
            countryIso +
            '" must be a supported ISO 3166-1 alpha-2 code',
        );
      }
    }
  }

  private throwLocalityWriteError(e: unknown): never {
    if (e instanceof LocalityNameConflictError) {
      throw new ConflictException(e.message, { cause: e });
    }
    throw e;
  }
}
