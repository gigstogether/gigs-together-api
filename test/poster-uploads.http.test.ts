/* eslint vitest/expect-expect: ["error", { "assertFunctionNames": ["expect", "expectHttpError"] }] */
import type { Server } from 'node:http';
import { ConsoleLogger, ValidationPipe, VersioningType } from '@nestjs/common';
import type { INestApplication, Provider } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { Response, Test as HttpRequest } from 'supertest';

import { AdminGigCandidateController } from '@modules/admin/admin-gig-candidate/admin-gig-candidate.controller';
import { AdminGigCandidateService } from '@modules/admin/admin-gig-candidate/admin-gig-candidate.service';
import { AdminGigController } from '@modules/admin/admin-gig/admin-gig.controller';
import { AdminGigService } from '@modules/admin/admin-gig/admin-gig.service';
import { AiService } from '@modules/ai/ai.service';
import { AlertingService } from '@modules/alerting/alerting.service';
import { AuthConfigModule } from '@modules/auth/auth-config.module';
import { AuthenticationService } from '@modules/auth/authentication.service';
import { AuthorizationService } from '@modules/auth/authorization.service';
import { BucketService } from '@modules/bucket/bucket.service';
import { CalendarService } from '@modules/calendar/calendar.service';
import { CommunityService } from '@modules/community/community.service';
import { COMMUNITY_REPOSITORY } from '@modules/community/repositories/community.repository';
import type { CommunityRepository } from '@modules/community/repositories/community.repository';
import type { Community } from '@modules/community/types/community.types';
import { GigCandidateController } from '@modules/gig-candidate/gig-candidate.controller';
import { GigCandidateService } from '@modules/gig-candidate/gig-candidate.service';
import { GigCandidateFeedbackService } from '@modules/gig-candidate/gig-candidate-feedback.service';
import { GigCandidateApprovalService } from '@modules/gig-candidate/gig-candidate-approval/gig-candidate-approval.service';
import { GIG_CANDIDATE_APPROVAL_REPOSITORY } from '@modules/gig-candidate/gig-candidate-approval/repositories/gig-candidate-approval.repository';
import { GigCandidatePosterService } from '@modules/gig-candidate/gig-candidate-poster/gig-candidate-poster.service';
import { GIG_CANDIDATE_REPOSITORY } from '@modules/gig-candidate/repositories/gig-candidate.repository';
import type { GigCandidateRepository } from '@modules/gig-candidate/repositories/gig-candidate.repository';
import { GigCandidateStatus } from '@modules/gig-candidate/types/gig-candidate-status.enum';
import type { GigCandidate } from '@modules/gig-candidate/types/gig-candidate.types';
import { GigService } from '@modules/gig/gig.service';
import { GigCalendarService } from '@modules/gig/gig-calendar/gig-calendar.service';
import { GigFeedRevalidationService } from '@modules/gig/gig-feed/gig-feed-revalidation.service';
import { GigPosterService } from '@modules/gig/gig-poster/gig-poster.service';
import { GIG_REPOSITORY } from '@modules/gig/repositories/gig.repository';
import type { GigRepository } from '@modules/gig/repositories/gig.repository';
import { GigSourceType } from '@modules/gig/types/gig-source-type.enum';
import { GigSourceUserOriginType } from '@modules/gig/types/gig-source-user-origin-type.enum';
import type { PlainGig } from '@modules/gig/types/gig.types';
import { LocaleService } from '@modules/locale/locale.service';
import { LOCALE_REPOSITORY } from '@modules/locale/repositories/locale.repository';
import type { LocaleRepository } from '@modules/locale/repositories/locale.repository';
import { CountryService } from '@modules/location/country/country.service';
import { LocalityService } from '@modules/location/locality/locality.service';
import { LOCALITY_REPOSITORY } from '@modules/location/locality/repositories/locality.repository';
import type { LocalityRepository } from '@modules/location/locality/repositories/locality.repository';
import type { Locality } from '@modules/location/locality/types/locality.types';
import { VenueService } from '@modules/location/venue/venue.service';
import { VENUE_REPOSITORY } from '@modules/location/venue/repositories/venue.repository';
import type { VenueRepository } from '@modules/location/venue/repositories/venue.repository';
import type { Venue } from '@modules/location/venue/types/venue.types';
import { RemoteImageService } from '@modules/remote-image/remote-image.service';
import { TelegramComposerService } from '@modules/telegram/telegram-composer.service';
import { TelegramService } from '@modules/telegram/telegram.service';
import { TelegramGigCandidateService } from '@modules/telegram/telegram-gig-candidate/telegram-gig-candidate.service';
import { TelegramGigService } from '@modules/telegram/telegram-gig/telegram-gig.service';
import { TranslationCacheService } from '@modules/translation/translation-cache.service';
import { TranslationRevalidateService } from '@modules/translation/translation-revalidate.service';
import { TranslationService } from '@modules/translation/translation.service';
import { TRANSLATION_REPOSITORY } from '@modules/translation/repositories/translation.repository';
import type { TranslationRepository } from '@modules/translation/repositories/translation.repository';
import { UserService } from '@modules/user/user.service';
import { USER_REPOSITORY } from '@modules/user/repositories/user.repository';
import type { UserRepository } from '@modules/user/repositories/user.repository';
import { UserRole } from '@modules/user/types/user-role.enum';
import type { User } from '@modules/user/types/user.types';
import { GlobalExceptionFilter } from '../src/filters/global-exception.filter';

const MAX_POSTER_BYTES = 10 * 1024 * 1024;
const COMMUNITY_ID = '507f1f77bcf86cd799439011';
const LOCALITY_ID = '507f1f77bcf86cd799439012';
const VENUE_ID = '507f1f77bcf86cd799439013';
const USER_ID = '507f1f77bcf86cd799439014';
const CANDIDATE_ID = '507f1f77bcf86cd799439015';
const GIG_ID = '507f1f77bcf86cd799439016';
const PUBLIC_ID = 'poster-upload-2026-12-20';
const DEFAULT_POSTER_URL = 'https://images.example.test/default.png';
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0AAAAABJRU5ErkJggg==',
  'base64',
);
const JPEG = Buffer.from(
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIQAxAAAAF//8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABBQJ//8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAwEBPwF//8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAgEBPwF//8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQAGPwJ//8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPyF//9oADAMBAAIAAwAAABD/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAEDAQE/EB//xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAECAQE/EB//xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAE/EB//2Q==',
  'base64',
);

interface UploadEndpoint {
  name: string;
  method: 'post' | 'patch';
  path: string;
  fields: Record<string, string>;
  successStatus: 200 | 201;
  bodyField: 'gig' | 'gigDraft';
  resource: 'candidate' | 'gig';
  hasDefaultPoster: boolean;
}

const draft = { communityIds: [COMMUNITY_ID], title: 'Poster upload' };
const endpoints: UploadEndpoint[] = [
  {
    name: 'GigCandidateController.createGigCandidate',
    method: 'post',
    path: '/v1/gig-candidates',
    fields: {
      gig: JSON.stringify({
        communityId: COMMUNITY_ID,
        localityId: LOCALITY_ID,
        title: draft.title,
      }),
    },
    successStatus: 201,
    bodyField: 'gig',
    resource: 'candidate',
    hasDefaultPoster: false,
  },
  {
    name: 'AdminGigCandidateController.createGigCandidate',
    method: 'post',
    path: '/v1/admin/gig-candidates',
    fields: { localityId: LOCALITY_ID, gigDraft: JSON.stringify(draft) },
    successStatus: 201,
    bodyField: 'gigDraft',
    resource: 'candidate',
    hasDefaultPoster: true,
  },
  {
    name: 'AdminGigCandidateController.updateGigCandidateGigDraft',
    method: 'patch',
    path: `/v1/admin/gig-candidates/${CANDIDATE_ID}/gig-draft`,
    fields: {
      localityId: LOCALITY_ID,
      expectedVersion: '0',
      gigDraft: JSON.stringify(draft),
    },
    successStatus: 200,
    bodyField: 'gigDraft',
    resource: 'candidate',
    hasDefaultPoster: false,
  },
  {
    name: 'AdminGigController.updateGigByPublicId',
    method: 'patch',
    path: `/v1/admin/gigs/${PUBLIC_ID}`,
    fields: {
      expectedVersion: '0',
      gig: JSON.stringify({
        ...draft,
        venueIds: [VENUE_ID],
        date: '2026-12-20',
        ticketsUrl: 'https://tickets.example.test/gig',
      }),
    },
    successStatus: 200,
    bodyField: 'gig',
    resource: 'gig',
    hasDefaultPoster: false,
  },
];

function buildCandidate(): GigCandidate {
  return {
    id: CANDIDATE_ID,
    status: GigCandidateStatus.Reviewing,
    version: 0,
    localityId: LOCALITY_ID,
    source: {
      type: GigSourceType.User,
      userId: USER_ID,
      origin: { type: GigSourceUserOriginType.Admin },
    },
    gigDraft: { ...draft, poster: { bucketPath: '/existing-poster' } },
    posts: [],
    createdAt: new Date('2026-12-01T10:00:00Z'),
    updatedAt: new Date('2026-12-01T10:00:00Z'),
  };
}

function buildGig(): PlainGig {
  const candidate = buildCandidate();
  return {
    id: GIG_ID,
    publicId: PUBLIC_ID,
    ...draft,
    venueIds: [VENUE_ID],
    date: Date.parse('2026-12-20T00:00:00Z'),
    ticketsUrl: 'https://tickets.example.test/gig',
    poster: { bucketPath: '/existing-poster' },
    isVisible: true,
    version: 0,
    source: candidate.source,
    posts: [],
    createdAt: candidate.createdAt,
    updatedAt: candidate.updatedAt,
  };
}

function paddedPng(size: number): Buffer {
  // Keep the PNG intact and pad after IEND to exercise the exact transport size.
  return Buffer.concat([PNG, Buffer.alloc(size - PNG.length)]);
}

describe('poster uploads', () => {
  let app: INestApplication;
  let server: Server;
  let authCookie: string;
  let candidate: GigCandidate;
  let gig: PlainGig;

  const locality: Locality = {
    id: LOCALITY_ID,
    name: 'Barcelona',
    countryIso: 'ES',
    aliases: [],
    timeZone: 'Europe/Madrid',
  };
  const community: Community = {
    id: COMMUNITY_ID,
    countryIso: 'ES',
    slug: 'barcelona',
    nameTranslationKey: 'communities.barcelona',
    timeZone: locality.timeZone,
    isActive: true,
    defaultLocalityId: LOCALITY_ID,
    coverageLocalityIds: [LOCALITY_ID],
  };
  const venue: Venue = {
    id: VENUE_ID,
    localityId: LOCALITY_ID,
    name: 'Test venue',
    aliases: [],
    isActive: true,
  };
  const user: User = {
    id: USER_ID,
    status: 'active',
    roles: [UserRole.Admin],
    identities: [],
    displayName: 'Upload tester',
    createdAt: new Date('2026-12-01T10:00:00Z'),
    updatedAt: new Date('2026-12-01T10:00:00Z'),
  };
  const bucket = {
    upload: vi.fn<BucketService['upload']>((input) =>
      Promise.resolve(`/${input.key}`),
    ),
    getPublicFileUrl: vi.fn<BucketService['getPublicFileUrl']>(
      (path) => `https://images.example.test${path}`,
    ),
  } satisfies Pick<BucketService, 'upload' | 'getPublicFileUrl'>;
  const remoteImage = {
    download: vi.fn<RemoteImageService['download']>(),
  } satisfies Pick<RemoteImageService, 'download'>;
  const candidateRepository = {
    createId: vi.fn<GigCandidateRepository['createId']>(() => CANDIDATE_ID),
    findById: vi.fn<GigCandidateRepository['findById']>(() =>
      Promise.resolve(candidate),
    ),
    createGigCandidate: vi.fn<GigCandidateRepository['createGigCandidate']>(
      (params) => {
        candidate = {
          ...buildCandidate(),
          id: params.gigCandidateId,
          status: params.status,
          source: params.source,
          gigDraft: params.gigDraft,
        };
        if (params.localityId !== undefined) {
          candidate.localityId = params.localityId;
        }
        return Promise.resolve(candidate);
      },
    ),
    updateGigCandidateGigDraft: vi.fn<
      GigCandidateRepository['updateGigCandidateGigDraft']
    >((params) => {
      candidate = {
        ...candidate,
        gigDraft: params.gigDraft,
        version: candidate.version + 1,
      };
      if (params.localityId !== undefined) {
        candidate.localityId = params.localityId;
      }
      return Promise.resolve(candidate);
    }),
    appendGigCandidatePostIfAbsent: vi.fn<
      GigCandidateRepository['appendGigCandidatePostIfAbsent']
    >((params) => {
      candidate = {
        ...candidate,
        posts: [...candidate.posts, params.post],
        version: candidate.version + 1,
      };
      return Promise.resolve(candidate);
    }),
  } satisfies Partial<GigCandidateRepository>;
  const gigRepository = {
    findByPublicId: vi.fn<GigRepository['findByPublicId']>(() =>
      Promise.resolve(gig),
    ),
    updateByPublicId: vi.fn<GigRepository['updateByPublicId']>((params) => {
      gig = { ...gig, ...params, version: gig.version + 1 };
      return Promise.resolve(gig);
    }),
  } satisfies Partial<GigRepository>;
  const telegramCandidates = {
    sendIntakePost: vi.fn<TelegramGigCandidateService['sendIntakePost']>(),
    sendModerationPost:
      vi.fn<TelegramGigCandidateService['sendModerationPost']>(),
  } satisfies Partial<TelegramGigCandidateService>;

  beforeAll(async () => {
    // Keep application logic real; replace only repositories and external I/O adapters.
    const ioProviders: Provider[] = [
      { provide: BucketService, useValue: bucket },
      { provide: RemoteImageService, useValue: remoteImage },
      { provide: GIG_CANDIDATE_REPOSITORY, useValue: candidateRepository },
      { provide: GIG_REPOSITORY, useValue: gigRepository },
      {
        provide: COMMUNITY_REPOSITORY,
        useValue: {
          findByIds: vi
            .fn<CommunityRepository['findByIds']>()
            .mockResolvedValue([community]),
        } satisfies Partial<CommunityRepository>,
      },
      {
        provide: LOCALITY_REPOSITORY,
        useValue: {
          findById: vi
            .fn<LocalityRepository['findById']>()
            .mockResolvedValue(locality),
          findByIds: vi
            .fn<LocalityRepository['findByIds']>()
            .mockResolvedValue([locality]),
        } satisfies Partial<LocalityRepository>,
      },
      {
        provide: VENUE_REPOSITORY,
        useValue: {
          findByIds: vi
            .fn<VenueRepository['findByIds']>()
            .mockResolvedValue([venue]),
        } satisfies Partial<VenueRepository>,
      },
      {
        provide: USER_REPOSITORY,
        useValue: {
          findActiveUserIdsByRole: vi
            .fn<UserRepository['findActiveUserIdsByRole']>()
            .mockResolvedValue([USER_ID]),
          findActiveUserById: vi
            .fn<UserRepository['findActiveUserById']>()
            .mockResolvedValue(user),
          findActiveUsersByIds: vi
            .fn<UserRepository['findActiveUsersByIds']>()
            .mockResolvedValue([user]),
        } satisfies Partial<UserRepository>,
      },
      {
        provide: LOCALE_REPOSITORY,
        useValue: {
          findActiveLocalesOrdered: vi
            .fn<LocaleRepository['findActiveLocalesOrdered']>()
            .mockResolvedValue([
              { iso: 'en', nativeName: 'English', isActive: true, order: 0 },
            ]),
        } satisfies Partial<LocaleRepository>,
      },
      {
        provide: TRANSLATION_REPOSITORY,
        useValue: {
          findAllActiveRecords: vi
            .fn<TranslationRepository['findAllActiveRecords']>()
            .mockResolvedValue({ records: [], invalidDocuments: [] }),
        } satisfies Partial<TranslationRepository>,
      },
      { provide: TelegramGigCandidateService, useValue: telegramCandidates },
      {
        provide: TelegramGigService,
        useValue: {
          editPostsBestEffort: vi
            .fn<TelegramGigService['editPostsBestEffort']>()
            .mockResolvedValue({}),
        } satisfies Partial<TelegramGigService>,
      },
      // These I/O adapters are not reached by upload operations; an accidental call fails.
      { provide: AiService, useValue: {} satisfies Partial<AiService> },
      {
        provide: CalendarService,
        useValue: {} satisfies Partial<CalendarService>,
      },
      {
        provide: TelegramService,
        useValue: {} satisfies Partial<TelegramService>,
      },
      {
        provide: AlertingService,
        useValue: {} satisfies Partial<AlertingService>,
      },
      { provide: GIG_CANDIDATE_APPROVAL_REPOSITORY, useValue: {} },
    ];
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          skipProcessEnv: true,
          load: [
            () => ({
              NODE_ENV: 'test',
              JWT_SECRET: 'poster-upload-tests-access-secret',
              JWT_REFRESH_SECRET: 'poster-upload-tests-refresh-secret',
              DEFAULT_GIG_POSTER_URL: DEFAULT_POSTER_URL,
              APP_BASE_URL: 'https://app.example.test',
              FEED_REVALIDATE_SECRET: 'poster-upload-tests-revalidation-secret',
            }),
          ],
        }),
        AuthConfigModule,
      ],
      controllers: [
        GigCandidateController,
        AdminGigCandidateController,
        AdminGigController,
      ],
      providers: [
        JwtService,
        AuthenticationService,
        AuthorizationService,
        UserService,
        CountryService,
        LocalityService,
        VenueService,
        CommunityService,
        LocaleService,
        SchedulerRegistry,
        TranslationCacheService,
        TranslationRevalidateService,
        TranslationService,
        GigService,
        GigPosterService,
        GigFeedRevalidationService,
        GigCalendarService,
        GigCandidateService,
        GigCandidatePosterService,
        GigCandidateFeedbackService,
        GigCandidateApprovalService,
        AdminGigService,
        AdminGigCandidateService,
        TelegramComposerService,
        ...ioProviders,
      ],
    }).compile();

    app = module.createNestApplication({ logger: false });
    app.use(cookieParser());
    app.enableVersioning({ type: VersioningType.URI });
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidUnknownValues: false,
      }),
    );
    app.useGlobalFilters(
      new GlobalExceptionFilter(new ConsoleLogger({ logLevels: ['error'] })),
    );
    await app.init();
    server = app.getHttpServer();

    const authentication = module.get(AuthenticationService);
    const token = await authentication.signAccessToken({
      kind: 'telegram',
      userId: USER_ID,
      telegramUserId: 42,
      snapshot: { firstName: 'Upload tester' },
    });
    authCookie = `${authentication.getAccessCookieName()}=${token}`;
  });

  beforeEach(() => {
    vi.clearAllMocks();
    candidate = buildCandidate();
    gig = buildGig();
    remoteImage.download.mockResolvedValue({
      buffer: PNG,
      contentType: 'image/png',
    });
    const sentPost = {
      messageId: 123,
      chatId: -100123456,
      sentAtSeconds: Date.parse('2026-12-01T10:00:00Z') / 1_000, // 1,000 ms = 1 second.
      fileId: 'test-poster-file',
    };
    telegramCandidates.sendIntakePost.mockResolvedValue(sentPost);
    telegramCandidates.sendModerationPost.mockResolvedValue(sentPost);
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>((input) => {
        if (input !== 'https://app.example.test/api/revalidate/feed') {
          throw new Error('Unexpected HTTP request during poster upload');
        }
        return Promise.resolve(new globalThis.Response(null, { status: 204 }));
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  afterAll(async () => {
    await app?.close();
  });

  function uploadRequest(endpoint: UploadEndpoint): HttpRequest {
    const pending = request(server)
      [endpoint.method](endpoint.path)
      .set('Cookie', authCookie);
    for (const [field, value] of Object.entries(endpoint.fields)) {
      pending.field(field, value);
    }
    return pending;
  }

  function expectNoWrites(): void {
    expect({
      uploads: bucket.upload.mock.calls.length,
      creates: candidateRepository.createGigCandidate.mock.calls.length,
      candidateUpdates:
        candidateRepository.updateGigCandidateGigDraft.mock.calls.length,
      gigUpdates: gigRepository.updateByPublicId.mock.calls.length,
      intakePosts: telegramCandidates.sendIntakePost.mock.calls.length,
      moderationPosts: telegramCandidates.sendModerationPost.mock.calls.length,
    }).toEqual({
      uploads: 0,
      creates: 0,
      candidateUpdates: 0,
      gigUpdates: 0,
      intakePosts: 0,
      moderationPosts: 0,
    });
  }

  function expectHttpError(
    response: Response,
    endpoint: UploadEndpoint,
    status: 400 | 401 | 413,
  ): void {
    const body: unknown = response.body;
    expect(body).toMatchObject({
      statusCode: status,
      path: endpoint.path,
      method: endpoint.method.toUpperCase(),
      message: expect.any(String),
      error:
        status === 413
          ? 'Payload Too Large'
          : status === 401
            ? 'Unauthorized'
            : 'Bad Request',
    });
    expectNoWrites();
  }

  describe.each(endpoints)('$name', (endpoint) => {
    it.each([
      { name: 'PNG', buffer: PNG, mimetype: 'image/png' },
      { name: 'JPEG', buffer: JPEG, mimetype: 'image/jpeg' },
    ])(
      'should store identical bytes when a valid $name poster is uploaded',
      async (file) => {
        const response = await uploadRequest(endpoint)
          .attach('posterFile', file.buffer, {
            filename: 'poster',
            contentType: file.mimetype,
          })
          .expect(endpoint.successStatus);

        const body: unknown = response.body;
        expect(body).toMatchObject(
          endpoint.resource === 'candidate'
            ? { id: CANDIDATE_ID }
            : { publicId: PUBLIC_ID },
        );
        expect(bucket.upload).toHaveBeenCalledExactlyOnceWith({
          key: expect.any(String),
          buffer: file.buffer,
          mimetype: file.mimetype,
        });
        expect(remoteImage.download).not.toHaveBeenCalled();
        expect(
          endpoint.resource === 'gig' ? gig.title : candidate.gigDraft.title,
        ).toBe(draft.title);
      },
    );

    it.each([
      { name: 'one byte below 10 MiB', size: MAX_POSTER_BYTES - 1 },
      { name: 'exactly 10 MiB', size: MAX_POSTER_BYTES },
    ])('should accept a poster when its size is $name', async ({ size }) => {
      const file = paddedPng(size);

      await uploadRequest(endpoint)
        .attach('posterFile', file, {
          filename: 'poster.png',
          contentType: 'image/png',
        })
        .expect(endpoint.successStatus);

      const upload = bucket.upload.mock.calls[0];
      if (upload === undefined) {
        throw new Error('Expected the accepted poster to reach bucket storage');
      }
      expect(upload[0].buffer.equals(file)).toBe(true);
    });

    it('should reject the upload when the file exceeds 10 MiB by one byte', async () => {
      const response = await uploadRequest(endpoint)
        .attach('posterFile', paddedPng(MAX_POSTER_BYTES + 1), {
          filename: 'poster.png',
          contentType: 'image/png',
        })
        .expect(413);

      expectHttpError(response, endpoint, 413);
    });

    it('should reject the upload when the file field has an unexpected name', async () => {
      const response = await uploadRequest(endpoint)
        .attach('wrongField', PNG, 'poster.png')
        .expect(400);

      expectHttpError(response, endpoint, 400);
    });

    it('should reject the upload when two files use the posterFile field', async () => {
      const response = await uploadRequest(endpoint)
        .attach('posterFile', PNG, 'first.png')
        .attach('posterFile', PNG, 'second.png')
        .expect(400);

      expectHttpError(response, endpoint, 400);
    });

    it('should preserve optional-file behavior when no file is attached', async () => {
      await uploadRequest(endpoint).expect(endpoint.successStatus);

      expect(remoteImage.download.mock.calls).toEqual(
        endpoint.hasDefaultPoster ? [[DEFAULT_POSTER_URL]] : [],
      );
      expect(bucket.upload).toHaveBeenCalledTimes(
        endpoint.hasDefaultPoster ? 1 : 0,
      );
      if (!endpoint.hasDefaultPoster && endpoint.method === 'patch') {
        expect(
          endpoint.resource === 'gig' ? gig.poster : candidate.gigDraft.poster,
        ).toEqual({ bucketPath: '/existing-poster' });
      }
    });

    it.each([
      { name: 'an empty file', buffer: Buffer.alloc(0), mimetype: 'image/png' },
      {
        name: 'non-image bytes with a PNG MIME type',
        buffer: Buffer.from('not an image'),
        mimetype: 'image/png',
      },
      {
        name: 'SVG markup',
        buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
        mimetype: 'image/svg+xml',
      },
    ])(
      'should reject the upload when the poster contains $name',
      async (file) => {
        const response = await uploadRequest(endpoint)
          .attach('posterFile', file.buffer, {
            filename: 'poster.png',
            contentType: file.mimetype,
          })
          .expect(400);

        expectHttpError(response, endpoint, 400);
      },
    );

    it('should detect the image type when the declared MIME type is incorrect', async () => {
      await uploadRequest(endpoint)
        .attach('posterFile', PNG, {
          filename: 'poster.bin',
          contentType: 'application/octet-stream',
        })
        .expect(endpoint.successStatus);

      expect(bucket.upload).toHaveBeenCalledExactlyOnceWith({
        key: expect.any(String),
        buffer: PNG,
        mimetype: 'image/png',
      });
    });

    it('should reject the request when the multipart boundary is missing', async () => {
      const response = await request(server)
        [endpoint.method](endpoint.path)
        .set('Cookie', authCookie)
        .set('Content-Type', 'multipart/form-data')
        .send('invalid multipart')
        .expect(400);

      expectHttpError(response, endpoint, 400);
    });

    it('should reject the request when the multipart body ends before the file is complete', async () => {
      const response = await request(server)
        [endpoint.method](endpoint.path)
        .set('Cookie', authCookie)
        .set('Content-Type', 'multipart/form-data; boundary=unfinished-upload')
        .send(
          Buffer.concat([
            Buffer.from(
              '--unfinished-upload\r\nContent-Disposition: form-data; name="posterFile"; filename="poster.png"\r\nContent-Type: image/png\r\n\r\n',
            ),
            PNG,
          ]),
        )
        .expect(400);

      expectHttpError(response, endpoint, 400);
    });

    it('should reject the request when the JSON form field is invalid', async () => {
      const pending = request(server)
        [endpoint.method](endpoint.path)
        .set('Cookie', authCookie);
      for (const [field, value] of Object.entries(endpoint.fields)) {
        pending.field(field, field === endpoint.bodyField ? '{' : value);
      }

      const response = await pending
        .attach('posterFile', PNG, 'poster.png')
        .expect(400);

      expectHttpError(response, endpoint, 400);
    });

    it('should reject the upload when the user has no access cookie', async () => {
      const response = await request(server)
        [endpoint.method](endpoint.path)
        .attach('posterFile', PNG, 'poster.png')
        .expect(401);

      expectHttpError(response, endpoint, 401);
    });
  });
});
