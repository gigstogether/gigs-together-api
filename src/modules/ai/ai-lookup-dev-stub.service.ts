import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  getConfigBoolean,
  getConfigString,
  isProductionEnvironment,
} from '@shared/utils/env';
import type { AiGigLookupParams, AiGigLookupResult } from './ai-lookup.types';

const DEV_STUB_TITLES = [
  'Radiohead',
  'Arctic Monkeys',
  'Velvet Transit — After Hours Tour',
  'Foo Fighters — Live in Barcelona',
  'The Strokes',
  'June Static — Album Release Show',
  'Paramore',
  'The Paper Satellites feat. Iris Lane',
  'Northbound Lights',
  'The Midnight Signals — No Way Home Tour with Special Guests Harbor Avenue',
];

const DEV_STUB_DATE_RANGES = [
  { minDays: 1, maxDays: 7 },
  { minDays: 8, maxDays: 30 },
  { minDays: 31, maxDays: 90 },
];

@Injectable()
export class AiLookupDevStubService {
  private readonly logger = new Logger(AiLookupDevStubService.name);
  private static readonly DEV_STUB_COUNTRY = 'ES';
  private static readonly DEV_STUB_LOCALITY = 'Barcelona';
  private static readonly DEV_STUB_VENUE = 'Razzmatazz';
  private static readonly DEV_STUB_TICKETS_URL = 'https://example.com/dev-stub';
  // Cache the environment classification as part of this singleton's immutable configuration.
  private readonly isProduction: boolean;
  private readonly isStubEnabled: boolean;
  private readonly stubKeyword: string | undefined;
  private readonly defaultGigPosterUrl: string | undefined;

  constructor(configService: ConfigService) {
    this.isProduction = isProductionEnvironment(configService);
    this.isStubEnabled =
      getConfigBoolean(configService, 'AI_LOOKUP_DEV_STUB') ?? false;
    this.stubKeyword = getConfigString(
      configService,
      'AI_LOOKUP_DEV_STUB_KEYWORD',
    )?.toLowerCase();
    this.defaultGigPosterUrl = getConfigString(
      configService,
      'DEFAULT_GIG_POSTER_URL',
    );
  }

  getStubGig(params: AiGigLookupParams): AiGigLookupResult | null {
    if (!this.shouldUseStub(params)) {
      return null;
    }

    this.logger.log(
      `[AI lookup dev stub] name=${JSON.stringify(params.name)} location=${JSON.stringify(params.location)}`,
    );

    return this.buildStubGig();
  }

  private shouldUseStub(params: AiGigLookupParams): boolean {
    if (this.isProduction) {
      return false;
    }

    if (this.isStubEnabled) {
      return true;
    }

    if (this.stubKeyword === undefined) {
      return false;
    }

    const haystack = `${params.name} ${params.location}`.toLowerCase();
    return haystack.includes(this.stubKeyword);
  }

  private buildStubGig(): AiGigLookupResult {
    const titleIndex = Math.floor(Math.random() * DEV_STUB_TITLES.length);
    const dateRangeIndex = Math.floor(
      Math.random() * DEV_STUB_DATE_RANGES.length,
    );
    const { minDays, maxDays } = DEV_STUB_DATE_RANGES[dateRangeIndex];
    const daysAhead =
      minDays + Math.floor(Math.random() * (maxDays - minDays + 1));
    const now = new Date();
    const futureDate = new Date(
      Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate() + daysAhead,
        19,
        0,
        0,
        0,
      ),
    );

    return {
      title: DEV_STUB_TITLES[titleIndex],
      date: futureDate.toISOString(),
      ticketsUrl: AiLookupDevStubService.DEV_STUB_TICKETS_URL,
      posterUrl: this.defaultGigPosterUrl,
      locationHint: {
        locality: AiLookupDevStubService.DEV_STUB_LOCALITY,
        country: AiLookupDevStubService.DEV_STUB_COUNTRY,
        venue: AiLookupDevStubService.DEV_STUB_VENUE,
      },
    };
  }
}
