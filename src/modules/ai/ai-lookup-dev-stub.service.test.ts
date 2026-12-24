import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { AiLookupDevStubService } from './ai-lookup-dev-stub.service';

describe('AiLookupDevStubService', () => {
  function createService(
    config: Record<string, unknown> = {},
  ): AiLookupDevStubService {
    return new AiLookupDevStubService(
      new ConfigService({
        NODE_ENV: 'dev',
        AI_LOOKUP_DEV_STUB: '',
        AI_LOOKUP_DEV_STUB_KEYWORD: '',
        DEFAULT_GIG_POSTER_URL: '',
        ...config,
      }),
    );
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T12:00:00.000Z'));
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('should return a stub gig when the stub flag is enabled', () => {
    const service = createService({
      AI_LOOKUP_DEV_STUB: 'true',
      DEFAULT_GIG_POSTER_URL: ' https://cdn.example/default.jpg ',
    });

    expect(
      service.getStubGig({ name: 'Band', location: 'Barcelona' }),
    ).toMatchObject({
      ticketsUrl: 'https://example.com/dev-stub',
      posterUrl: 'https://cdn.example/default.jpg',
      locationHint: {
        locality: 'Barcelona',
        country: 'ES',
        venue: 'Razzmatazz',
      },
    });
  });

  it.each([
    [0, 'Band', 'Radiohead'],
    [0.75, 'Band', 'The Paper Satellites feat. Iris Lane'],
    [
      0.99,
      '',
      'The Midnight Signals — No Way Home Tour with Special Guests Harbor Avenue',
    ],
  ])(
    'should select the concert title for random value %s when the query name is %j',
    (randomValue, name, title) => {
      const service = createService({ AI_LOOKUP_DEV_STUB: 'true' });
      vi.spyOn(Math, 'random').mockReturnValue(randomValue);

      const gig = service.getStubGig({ name, location: 'Barcelona' });

      expect(gig?.title).toBe(title);
    },
  );

  it.each([
    [0, 0, '2027-01-01T19:00:00.000Z'],
    [0, 0.999, '2027-01-07T19:00:00.000Z'],
    [0.5, 0, '2027-01-08T19:00:00.000Z'],
    [0.5, 0.999, '2027-01-30T19:00:00.000Z'],
    [0.999, 0, '2027-01-31T19:00:00.000Z'],
    [0.999, 0.999, '2027-03-31T19:00:00.000Z'],
  ])(
    'should calculate the future date when the range and day draws are %s and %s',
    (rangeDraw, dayDraw, date) => {
      const service = createService({ AI_LOOKUP_DEV_STUB: 'true' });
      vi.setSystemTime(new Date('2026-12-31T23:59:59.999Z'));
      vi.spyOn(Math, 'random')
        .mockReturnValueOnce(0)
        .mockReturnValueOnce(rangeDraw)
        .mockReturnValueOnce(dayDraw);

      const gig = service.getStubGig({ name: 'Band', location: 'Barcelona' });

      expect(gig?.date).toBe(date);
    },
  );

  it.each(['Barcelona, Spain', 'Barcelona', '  Barcelona, ES  ', ''])(
    'should return catalog names without query text when the location is %j',
    (location) => {
      const service = createService({ AI_LOOKUP_DEV_STUB: 'true' });

      const gig = service.getStubGig({ name: 'Band', location });

      expect(gig?.locationHint).toEqual({
        locality: 'Barcelona',
        country: 'ES',
        venue: 'Razzmatazz',
      });
    },
  );

  it.each(['production', 'prod', ' PRODUCTION ', ' PROD '])(
    'should not return a stub gig when NODE_ENV is %s and the flag is enabled',
    (nodeEnv) => {
      const service = createService({
        NODE_ENV: nodeEnv,
        AI_LOOKUP_DEV_STUB: 'true',
      });

      expect(
        service.getStubGig({ name: 'Band', location: 'Barcelona' }),
      ).toBeNull();
    },
  );

  it.each(['production', 'prod'])(
    'should not return a stub gig when NODE_ENV is %s and a keyword matches',
    (nodeEnv) => {
      const service = createService({
        NODE_ENV: nodeEnv,
        AI_LOOKUP_DEV_STUB_KEYWORD: 'band',
      });

      expect(
        service.getStubGig({ name: 'Band', location: 'Barcelona' }),
      ).toBeNull();
    },
  );

  it.each([undefined, '', '   ', 'dev', 'development', 'test'])(
    'should return a stub gig when NODE_ENV is %j and the flag is enabled',
    (nodeEnv) => {
      const service = createService({
        NODE_ENV: nodeEnv,
        AI_LOOKUP_DEV_STUB: 'true',
      });

      expect(
        service.getStubGig({ name: 'Band', location: 'Barcelona' }),
      ).not.toBeNull();
    },
  );

  it('should not return a stub gig when neither flag nor keyword is configured', () => {
    const service = createService();

    expect(
      service.getStubGig({ name: 'Band', location: 'Barcelona' }),
    ).toBeNull();
  });

  it('should match a configured keyword case-insensitively', () => {
    const service = createService({
      AI_LOOKUP_DEV_STUB_KEYWORD: '  TEST GIG  ',
    });

    expect(
      service.getStubGig({
        name: 'A test gig',
        location: 'Barcelona',
      }),
    ).not.toBeNull();
  });

  it('should reject an invalid stub flag during initialization', () => {
    expect(() => createService({ AI_LOOKUP_DEV_STUB: 'sometimes' })).toThrow(
      'AI_LOOKUP_DEV_STUB must be a boolean.',
    );
  });
});
