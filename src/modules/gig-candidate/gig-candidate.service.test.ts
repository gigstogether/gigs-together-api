import { BadRequestException, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { TestingModule } from '@nestjs/testing';
import { Test } from '@nestjs/testing';

import { GigPosterService } from '../gig/gig-poster/gig-poster.service';
import { GigSourceType } from '../gig/types/gig-source-type.enum';
import { GigSourceUserOriginType } from '../gig/types/gig-source-user-origin-type.enum';
import { PostType } from '@shared/types/post-type.enum';
import { TelegramGigCandidateService } from '../telegram/telegram-gig-candidate/telegram-gig-candidate.service';
import { TelegramGigService } from '../telegram/telegram-gig/telegram-gig.service';
import { Messenger } from '@shared/types/messenger.enum';
import { AiService } from '../ai/ai.service';
import { CalendarService } from '../calendar/calendar.service';
import { GigFeedRevalidationService } from '../gig/gig-feed/gig-feed-revalidation.service';
import { GigCalendarService } from '../gig/gig-calendar/gig-calendar.service';
import { GigService } from '../gig/gig.service';
import { UserService } from '../user/user.service';
import { UserRole } from '../user/types/user-role.enum';
import { GIG_CANDIDATE_REPOSITORY } from './repositories/gig-candidate.repository';
import { GIG_CANDIDATE_APPROVAL_REPOSITORY } from './gig-candidate-approval/repositories/gig-candidate-approval.repository';
import {
  GigCandidateCommand,
  GigCandidateConflictError,
} from './gig-candidate-state-machine';
import { GigCandidateService } from './gig-candidate.service';
import type {
  GigCandidateLookupLocationMatch,
  MessengerGigCandidateImage,
} from './gig-candidate.service';
import { GigCandidateStatus } from './types/gig-candidate-status.enum';
import type { GigCandidate } from './types/gig-candidate.types';
import { GigCandidateApprovalValidationError } from './gig-candidate-approval/gig-candidate-approval';
import { GigCandidateApprovalService } from './gig-candidate-approval/gig-candidate-approval.service';
import type { GigApprovalResult } from './gig-candidate-approval/repositories/gig-candidate-approval.repository';
import { PostEditKind } from '../telegram/telegram-composer.service.types';
import { GigCandidateFeedbackService } from './gig-candidate-feedback.service';
import { GigCandidatePosterService } from './gig-candidate-poster/gig-candidate-poster.service';
import { BucketService } from '@modules/bucket/bucket.service';
import { AlertingService } from '@modules/alerting/alerting.service';
import { CommunityService } from '@modules/community/community.service';
import { LocalityService } from '@modules/location/locality/locality.service';
import { VenueService } from '@modules/location/venue/venue.service';
import type { GigCandidateGigDraft } from '@modules/gig/types/gig.types';

describe('GigCandidateService', () => {
  const jpegContentType = 'image/jpeg';

  let service: GigCandidateService;
  let approvalService: GigCandidateApprovalService;

  const gigCandidateRepositoryMock: {
    createId: ReturnType<typeof vi.fn>;
    createGigCandidate: ReturnType<typeof vi.fn>;
    findById: ReturnType<typeof vi.fn>;
    findMany: ReturnType<typeof vi.fn>;
    appendGigCandidatePostIfAbsent: ReturnType<typeof vi.fn>;
    sendGigCandidateToModeration: ReturnType<typeof vi.fn>;
    rejectGigCandidate: ReturnType<typeof vi.fn>;
    updateGigCandidateGigDraft: ReturnType<typeof vi.fn>;
    updateGigCandidateModerationPostFileId: ReturnType<typeof vi.fn>;
  } = {
    createId: vi.fn(),
    createGigCandidate: vi.fn(),
    findById: vi.fn(),
    findMany: vi.fn(),
    appendGigCandidatePostIfAbsent: vi.fn(),
    sendGigCandidateToModeration: vi.fn(),
    rejectGigCandidate: vi.fn(),
    updateGigCandidateGigDraft: vi.fn(),
    updateGigCandidateModerationPostFileId: vi.fn(),
  };

  const gigPosterServiceMock = {
    upload: vi.fn(),
  };

  const approvalTransactionMock = {
    createGigId: vi.fn(),
    findGigCandidateById: vi.fn(),
    findGigById: vi.fn(),
    isGigPublicIdTaken: vi.fn(),
    approveGigCandidate: vi.fn(),
    createGig: vi.fn(),
  };

  const gigCandidateApprovalRepositoryMock = {
    withTransaction: vi.fn(),
  };

  const telegramServiceMock = {
    sendGigCandidateIntakePost: vi.fn(),
    sendGigCandidateModerationPost: vi.fn(),
    updateGigCandidateIntakePostAfterModeration: vi.fn(),
    sendGigCandidateFeedback: vi.fn(),
    updateRejectedGigCandidatePost: vi.fn(),
    editGigCandidatePost: vi.fn(),
    updateGigModerationPost: vi.fn(),
  };

  const telegramGigCandidateServiceMock = {
    sendIntakePost: telegramServiceMock.sendGigCandidateIntakePost,
    sendModerationPost: telegramServiceMock.sendGigCandidateModerationPost,
    updateIntakePostAfterModeration:
      telegramServiceMock.updateGigCandidateIntakePostAfterModeration,
    sendFeedback: telegramServiceMock.sendGigCandidateFeedback,
    updateRejectedPost: telegramServiceMock.updateRejectedGigCandidatePost,
    editPost: telegramServiceMock.editGigCandidatePost,
  };

  const userServiceMock = {
    findActiveUserById: vi.fn(),
  };

  const aiServiceMock = {
    lookupGig: vi.fn(),
  };

  const bucketServiceMock = {
    upload: vi.fn(),
  };

  const alertingServiceMock = {
    reportFailureBestEffort: vi.fn(),
  };

  const communityServiceMock = {
    findById: vi.fn(),
    findByRoute: vi.fn(),
    requireActiveCommunityIds: vi.fn(),
  };

  const localityServiceMock = {
    findUniqueLocalityByName:
      vi.fn<LocalityService['findUniqueLocalityByName']>(),
    getLocalityById: vi.fn(),
    getLocalitiesByIds: vi.fn(),
  };

  const venueServiceMock = {
    findUniqueActiveVenueByName:
      vi.fn<VenueService['findUniqueActiveVenueByName']>(),
    getActiveVenueSelection: vi.fn(),
    getVenueSelections: vi.fn(),
  };

  const calendarServiceMock = { addEvent: vi.fn() };
  const gigFeedRevalidationServiceMock = {
    revalidateGigFeedsOrThrow: vi.fn(),
  };
  const gigServiceMock = {
    generateUniquePublicId: vi.fn(),
  };
  const gigCalendarServiceMock = { toCalendarEvent: vi.fn() };

  async function createService(
    configService: ConfigService,
  ): Promise<GigCandidateService> {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GigCandidateService,
        GigCandidateApprovalService,
        GigCandidateFeedbackService,
        GigCandidatePosterService,
        {
          provide: GIG_CANDIDATE_REPOSITORY,
          useValue: gigCandidateRepositoryMock,
        },
        {
          provide: GIG_CANDIDATE_APPROVAL_REPOSITORY,
          useValue: gigCandidateApprovalRepositoryMock,
        },
        { provide: GigPosterService, useValue: gigPosterServiceMock },
        {
          provide: TelegramGigService,
          useValue: {
            updateModerationPost: telegramServiceMock.updateGigModerationPost,
          },
        },
        {
          provide: TelegramGigCandidateService,
          useValue: telegramGigCandidateServiceMock,
        },
        { provide: AiService, useValue: aiServiceMock },
        { provide: BucketService, useValue: bucketServiceMock },
        { provide: AlertingService, useValue: alertingServiceMock },
        { provide: CalendarService, useValue: calendarServiceMock },
        {
          provide: GigFeedRevalidationService,
          useValue: gigFeedRevalidationServiceMock,
        },
        { provide: GigService, useValue: gigServiceMock },
        { provide: GigCalendarService, useValue: gigCalendarServiceMock },
        { provide: UserService, useValue: userServiceMock },
        { provide: CommunityService, useValue: communityServiceMock },
        { provide: LocalityService, useValue: localityServiceMock },
        { provide: VenueService, useValue: venueServiceMock },
        { provide: ConfigService, useValue: configService },
      ],
    }).compile();

    approvalService = module.get(GigCandidateApprovalService);
    return module.get(GigCandidateService);
  }

  beforeEach(async () => {
    localityServiceMock.findUniqueLocalityByName.mockResolvedValue(null);
    venueServiceMock.findUniqueActiveVenueByName.mockResolvedValue(null);
    gigPosterServiceMock.upload.mockResolvedValue(undefined);
    bucketServiceMock.upload.mockResolvedValue('/suggestions/image-id');
    gigServiceMock.generateUniquePublicId.mockImplementation(
      async (params: {
        isPublicIdTaken?: (publicId: string) => Promise<boolean>;
      }) => {
        await params.isPublicIdTaken?.('radiohead-2026-06-12');
        return 'radiohead-2026-06-12';
      },
    );
    gigCandidateApprovalRepositoryMock.withTransaction.mockImplementation(
      (
        work: (transaction: typeof approvalTransactionMock) => Promise<unknown>,
      ) => work(approvalTransactionMock),
    );
    userServiceMock.findActiveUserById.mockResolvedValue({
      id: '507f1f77bcf86cd799439088',
      status: 'active',
      roles: [],
      identities: [
        {
          type: 'messenger',
          messenger: Messenger.Telegram,
          externalUserId: '42',
        },
      ],
      createdAt: new Date('2026-08-22T10:00:00.000Z'),
      updatedAt: new Date('2026-08-22T10:00:00.000Z'),
    });
    communityServiceMock.findById.mockResolvedValue({
      id: '507f1f77bcf86cd799439011',
      countryIso: 'ES',
      slug: 'barcelona',
      nameTranslationKey: 'barcelona.name',
      timeZone: 'Europe/Madrid',
      isActive: true,
    });
    communityServiceMock.requireActiveCommunityIds.mockImplementation(
      (communityIds: string[]) =>
        Promise.resolve(
          communityIds.map((communityId) => communityId.toLowerCase()),
        ),
    );
    communityServiceMock.findByRoute.mockResolvedValue({
      id: '507f1f77bcf86cd799439011',
      countryIso: 'ES',
      slug: 'barcelona',
      nameTranslationKey: 'barcelona.name',
      timeZone: 'Europe/Madrid',
      isActive: true,
    });
    localityServiceMock.getLocalityById.mockResolvedValue({
      id: '507f1f77bcf86cd799439012',
      countryIso: 'ES',
      name: 'Barcelona',
      aliases: [],
      timeZone: 'Europe/Madrid',
    });
    localityServiceMock.getLocalitiesByIds.mockImplementation(
      async (localityIds: string[]) =>
        localityIds.map((id) => ({
          id,
          countryIso: 'ES',
          name: 'Barcelona',
          aliases: [],
          timeZone: 'Europe/Madrid',
        })),
    );
    venueServiceMock.getActiveVenueSelection.mockResolvedValue({
      locality: {
        id: '507f1f77bcf86cd799439012',
        countryIso: 'ES',
        name: 'Barcelona',
        aliases: [],
        timeZone: 'Europe/Madrid',
      },
      venues: [],
    });
    venueServiceMock.getVenueSelections.mockImplementation(
      async (venueIdGroups: string[][]) =>
        venueIdGroups.map((venueIds) => ({
          locality: {
            id: '507f1f77bcf86cd799439012',
            countryIso: 'ES',
            name: 'Barcelona',
            aliases: [],
            timeZone: 'Europe/Madrid',
          },
          venues: venueIds.map((id) => ({
            id,
            localityId: '507f1f77bcf86cd799439012',
            name: 'Razzmatazz',
            aliases: [],
            isActive: true,
          })),
        })),
    );

    service = await createService(
      new ConfigService({
        SHOULD_SEND_GIG_SUBMISSION_FEEDBACK_TO_ADMINS: '',
        DEFAULT_GIG_POSTER_URL: 'https://cdn.example/default.jpg',
      }),
    );
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  describe('createMessengerGigCandidate', () => {
    it('should create an anonymous messenger candidate without a physical location assignment', async () => {
      const gigCandidate = buildGigCandidate({
        source: {
          type: GigSourceType.User,
          origin: {
            type: GigSourceUserOriginType.Messenger,
            messenger: Messenger.Telegram,
            message: { chatId: -100123, messageId: 42 },
          },
          originalText: 'Radiohead in Barcelona',
        },
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
        },
      });
      gigCandidateRepositoryMock.createId.mockReturnValue(gigCandidate.id);
      gigCandidateRepositoryMock.createGigCandidate.mockResolvedValue(
        gigCandidate,
      );

      const result = await service.createMessengerGigCandidate({
        messenger: Messenger.Telegram,
        chatId: -100123,
        messageId: 42,
        originalText: 'Radiohead in Barcelona',
      });

      expect(result).toEqual(gigCandidate);
      expect(bucketServiceMock.upload).not.toHaveBeenCalled();
      expect(
        gigCandidateRepositoryMock.createGigCandidate,
      ).toHaveBeenCalledWith({
        gigCandidateId: gigCandidate.id,
        status: GigCandidateStatus.New,
        source: {
          type: GigSourceType.User,
          origin: {
            type: GigSourceUserOriginType.Messenger,
            messenger: Messenger.Telegram,
            message: { chatId: -100123, messageId: 42 },
          },
          originalText: 'Radiohead in Barcelona',
        },
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
        },
      });
      expect(communityServiceMock.findByRoute).toHaveBeenCalledWith({
        countryIso: 'ES',
        communitySlug: 'barcelona',
      });
    });

    it('should upload and store an image-only messenger source', async () => {
      const imageBuffer = Buffer.from('image bytes');
      const gigCandidate = buildGigCandidate({
        source: {
          type: GigSourceType.User,
          origin: {
            type: GigSourceUserOriginType.Messenger,
            messenger: Messenger.Telegram,
            message: { chatId: -100123, messageId: 42 },
          },
          image: {
            bucketPath: '/suggestions/image-id',
            telegramFileId: 'telegram-image-file-id',
          },
        },
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
        },
      });
      gigCandidateRepositoryMock.createId.mockReturnValue(gigCandidate.id);
      gigCandidateRepositoryMock.createGigCandidate.mockResolvedValue(
        gigCandidate,
      );

      const result = await service.createMessengerGigCandidate({
        messenger: Messenger.Telegram,
        chatId: -100123,
        messageId: 42,
        image: {
          buffer: imageBuffer,
          telegramFileId: 'telegram-image-file-id',
          contentType: 'image/jpeg',
        },
      });

      expect(result).toEqual(gigCandidate);
      expect(bucketServiceMock.upload).toHaveBeenCalledWith({
        key: expect.stringMatching(
          /^suggestions\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
        ),
        buffer: imageBuffer,
        mimetype: 'image/jpeg',
      });
      expect(
        gigCandidateRepositoryMock.createGigCandidate,
      ).toHaveBeenCalledWith({
        gigCandidateId: gigCandidate.id,
        status: GigCandidateStatus.New,
        source: {
          type: GigSourceType.User,
          origin: {
            type: GigSourceUserOriginType.Messenger,
            messenger: Messenger.Telegram,
            message: { chatId: -100123, messageId: 42 },
          },
          image: {
            bucketPath: '/suggestions/image-id',
            telegramFileId: 'telegram-image-file-id',
          },
        },
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
        },
      });
    });

    const invalidImageCases = [
      {
        name: 'empty image buffer',
        image: {
          buffer: Buffer.alloc(0),
          telegramFileId: 'telegram-image-file-id',
          contentType: jpegContentType,
        },
        expectedMessage: 'image buffer must be non-empty',
      },
      {
        name: 'blank Telegram file ID',
        image: {
          buffer: Buffer.from('image'),
          telegramFileId: '   ',
          contentType: jpegContentType,
        },
        expectedMessage: 'image telegramFileId must be non-empty',
      },
    ] satisfies Array<{
      name: string;
      image: MessengerGigCandidateImage;
      expectedMessage: string;
    }>;

    it.each(invalidImageCases)(
      'should reject $name',
      async ({ image, expectedMessage }) => {
        await expect(
          service.createMessengerGigCandidate({
            messenger: Messenger.Telegram,
            chatId: -100123,
            messageId: 42,
            image,
          }),
        ).rejects.toThrowError(expectedMessage);
        expect(bucketServiceMock.upload).not.toHaveBeenCalled();
        expect(
          gigCandidateRepositoryMock.createGigCandidate,
        ).not.toHaveBeenCalled();
      },
    );

    it('should not create a candidate when the image upload fails', async () => {
      bucketServiceMock.upload.mockRejectedValueOnce(
        new Error('Bucket unavailable'),
      );

      await expect(
        service.createMessengerGigCandidate({
          messenger: Messenger.Telegram,
          chatId: -100123,
          messageId: 42,
          image: {
            buffer: Buffer.from('image'),
            telegramFileId: 'telegram-image-file-id',
            contentType: 'image/jpeg',
          },
        }),
      ).rejects.toThrowError('Bucket unavailable');
      expect(
        gigCandidateRepositoryMock.createGigCandidate,
      ).not.toHaveBeenCalled();
    });

    it('should associate a messenger candidate with an existing User', async () => {
      const userId = '507f1f77bcf86cd799439088';
      const gigCandidate = buildGigCandidate({
        source: {
          type: GigSourceType.User,
          userId,
          origin: {
            type: GigSourceUserOriginType.Messenger,
            messenger: Messenger.Telegram,
            message: { chatId: -100123, messageId: 42 },
          },
          originalText: 'Radiohead in Barcelona',
        },
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
        },
      });
      gigCandidateRepositoryMock.createId.mockReturnValue(gigCandidate.id);
      gigCandidateRepositoryMock.createGigCandidate.mockResolvedValue(
        gigCandidate,
      );

      await service.createMessengerGigCandidate({
        messenger: Messenger.Telegram,
        chatId: -100123,
        messageId: 42,
        originalText: 'Radiohead in Barcelona',
        userId,
      });

      expect(
        gigCandidateRepositoryMock.createGigCandidate,
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          source: expect.objectContaining({ userId }),
        }),
      );
    });

    it.each([
      {
        name: 'zero chat id',
        chatId: 0,
        messageId: 42,
        originalText: 'Radiohead in Barcelona',
        expectedMessage: 'chatId must be a non-zero safe integer',
      },
      {
        name: 'non-positive message id',
        chatId: -100123,
        messageId: 0,
        originalText: 'Radiohead in Barcelona',
        expectedMessage: 'messageId must be a positive safe integer',
      },
      {
        name: 'blank original text',
        chatId: -100123,
        messageId: 42,
        originalText: '   ',
        expectedMessage: 'originalText must be non-empty when provided',
      },
    ])(
      'should reject $name',
      async ({ chatId, messageId, originalText, expectedMessage }) => {
        const createGigCandidate = service.createMessengerGigCandidate({
          messenger: Messenger.Telegram,
          chatId,
          messageId,
          originalText,
        });

        await expect(createGigCandidate).rejects.toThrowError(
          BadRequestException,
        );
        await expect(createGigCandidate).rejects.toThrowError(expectedMessage);
        expect(
          gigCandidateRepositoryMock.createGigCandidate,
        ).not.toHaveBeenCalled();
      },
    );

    it('should reject a messenger source without text or image', async () => {
      await expect(
        service.createMessengerGigCandidate({
          messenger: Messenger.Telegram,
          chatId: -100123,
          messageId: 42,
        }),
      ).rejects.toThrowError('originalText or image is required');
      expect(bucketServiceMock.upload).not.toHaveBeenCalled();
      expect(
        gigCandidateRepositoryMock.createGigCandidate,
      ).not.toHaveBeenCalled();
    });
  });

  describe('submitMessengerGigCandidate', () => {
    it('should send and store an Intake post for a Telegram suggestion', async () => {
      const gigCandidate = buildGigCandidate({
        source: {
          type: GigSourceType.User,
          origin: {
            type: GigSourceUserOriginType.Messenger,
            messenger: Messenger.Telegram,
            message: { chatId: -100123, messageId: 42 },
          },
          originalText: 'Radiohead in Barcelona',
        },
      });
      const withIntakePost = buildGigCandidate({
        ...gigCandidate,
        version: 1,
        posts: [
          {
            to: Messenger.Telegram,
            type: PostType.Intake,
            chatId: -1003001,
            id: 70,
            date: 1_790_013_012_000,
          },
        ],
      });
      gigCandidateRepositoryMock.createId.mockReturnValue(gigCandidate.id);
      gigCandidateRepositoryMock.createGigCandidate.mockResolvedValue(
        gigCandidate,
      );
      telegramServiceMock.sendGigCandidateIntakePost.mockResolvedValue({
        chatId: -1003001,
        messageId: 70,
        sentAtSeconds: 1_790_013_012,
      });
      gigCandidateRepositoryMock.appendGigCandidatePostIfAbsent.mockResolvedValue(
        withIntakePost,
      );

      const result = await service.submitMessengerGigCandidate({
        messenger: Messenger.Telegram,
        chatId: -100123,
        messageId: 42,
        originalText: 'Radiohead in Barcelona',
      });

      expect(result).toEqual(withIntakePost);
      expect(
        telegramServiceMock.sendGigCandidateIntakePost,
      ).toHaveBeenCalledWith({ gigCandidate });
      expect(
        gigCandidateRepositoryMock.appendGigCandidatePostIfAbsent,
      ).toHaveBeenCalledWith({
        gigCandidateId: gigCandidate.id,
        expectedVersion: 0,
        post: {
          to: Messenger.Telegram,
          type: PostType.Intake,
          chatId: -1003001,
          id: 70,
          date: 1_790_013_012_000,
        },
      });
    });

    it('should keep the candidate when sending the Intake post fails', async () => {
      const gigCandidate = buildGigCandidate({
        source: {
          type: GigSourceType.User,
          origin: {
            type: GigSourceUserOriginType.Messenger,
            messenger: Messenger.Telegram,
            message: { chatId: -100123, messageId: 42 },
          },
          originalText: 'Radiohead in Barcelona',
        },
      });
      const loggerSpy = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      gigCandidateRepositoryMock.createId.mockReturnValue(gigCandidate.id);
      gigCandidateRepositoryMock.createGigCandidate.mockResolvedValue(
        gigCandidate,
      );
      telegramServiceMock.sendGigCandidateIntakePost.mockRejectedValue(
        new Error('Telegram unavailable'),
      );

      const result = await service.submitMessengerGigCandidate({
        messenger: Messenger.Telegram,
        chatId: -100123,
        messageId: 42,
        originalText: 'Radiohead in Barcelona',
      });

      expect(result).toEqual(gigCandidate);
      expect(loggerSpy).toHaveBeenCalledWith(
        expect.stringContaining(
          `sendGigCandidateIntakePost failed for gigCandidateId=${gigCandidate.id}`,
        ),
      );
      expect(
        gigCandidateRepositoryMock.appendGigCandidatePostIfAbsent,
      ).not.toHaveBeenCalled();
    });
  });

  describe('createPublicGigCandidate', () => {
    it.each([
      {
        venueIds: undefined,
        suggestedVenueNames: [' Sala Nueva '],
        expectedNames: ['Sala Nueva'],
      },
      {
        venueIds: ['507f1f77bcf86cd799439013'],
        suggestedVenueNames: ['Sala Nueva'],
        expectedNames: ['Sala Nueva'],
      },
      {
        venueIds: undefined,
        suggestedVenueNames: [],
        expectedNames: undefined,
      },
    ])(
      'should store only the supplied suggestions when venues are $venueIds and names are $suggestedVenueNames',
      async ({ venueIds, suggestedVenueNames, expectedNames }) => {
        const created = buildGigCandidate({
          localityId: '507f1f77bcf86cd799439012',
          gigDraft: {
            communityIds: ['507f1f77bcf86cd799439011'],
            title: 'Band',
          },
        });
        gigCandidateRepositoryMock.createId.mockReturnValue(created.id);
        gigCandidateRepositoryMock.createGigCandidate.mockResolvedValue(
          created,
        );
        telegramServiceMock.sendGigCandidateIntakePost.mockResolvedValue(
          undefined,
        );

        await service.createPublicGigCandidate({
          gig: {
            communityId: '507f1f77bcf86cd799439011',
            localityId: '507f1f77bcf86cd799439012',
            venueIds,
            suggestedVenueNames,
            title: 'Band',
          },
          user: {
            userId: '507f1f77bcf86cd799439088',
            tgUser: { id: 1, first_name: 'A' },
            isAdmin: false,
          },
        });

        const params =
          gigCandidateRepositoryMock.createGigCandidate.mock.calls[0]?.[0];
        if (expectedNames === undefined)
          expect(params).not.toHaveProperty('suggestedVenueNames');
        else
          expect(params).toMatchObject({ suggestedVenueNames: expectedNames });
        expect(params.gigDraft).not.toHaveProperty('suggestedVenueNames');
        if (venueIds === undefined)
          expect(params.localityId).toBe('507f1f77bcf86cd799439012');
        else {
          expect(params).not.toHaveProperty('localityId');
          expect(params.gigDraft.venueIds).toEqual(venueIds);
        }
      },
    );

    it.each([
      { names: [''], message: 'unique non-empty' },
      { names: ['   '], message: 'unique non-empty' },
      { names: ['Sala', 'sala'], message: 'unique non-empty' },
      { names: ['A'.repeat(161)], message: '160 characters' },
      {
        names: Array.from({ length: 21 }, (_, index) => `Hall ${index}`),
        message: 'at most 20',
      },
    ])(
      'should reject invalid suggested names when they are $names',
      async ({ names, message }) => {
        const result = service.createPublicGigCandidate({
          gig: {
            communityId: '507f1f77bcf86cd799439011',
            localityId: '507f1f77bcf86cd799439012',
            suggestedVenueNames: names,
            title: 'Band',
          },
          user: {
            userId: '507f1f77bcf86cd799439088',
            tgUser: { id: 1, first_name: 'A' },
            isAdmin: false,
          },
        });

        await expect(result).rejects.toBeInstanceOf(BadRequestException);
        await expect(result).rejects.toThrow(message);
        expect(
          gigCandidateRepositoryMock.createGigCandidate,
        ).not.toHaveBeenCalled();
      },
    );

    it('should reject a mixed selection when the combined venue limit is exceeded', async () => {
      await expect(
        service.createPublicGigCandidate({
          gig: {
            communityId: '507f1f77bcf86cd799439011',
            localityId: '507f1f77bcf86cd799439012',
            venueIds: ['507f1f77bcf86cd799439013'],
            suggestedVenueNames: Array.from(
              { length: 20 },
              (_, index) => `Hall ${index}`,
            ),
            title: 'Band',
          },
          user: {
            userId: '507f1f77bcf86cd799439088',
            tgUser: { id: 1, first_name: 'A' },
            isAdmin: false,
          },
        }),
      ).rejects.toThrow(/at most 20 Venues in total/);
    });

    it('should reject a suggested alias when it duplicates a selected venue', async () => {
      venueServiceMock.getActiveVenueSelection.mockResolvedValueOnce({
        locality: { id: '507f1f77bcf86cd799439012' },
        venues: [{ name: 'Razzmatazz', aliases: ['The Loft'] }],
      });

      await expect(
        service.createPublicGigCandidate({
          gig: {
            communityId: '507f1f77bcf86cd799439011',
            localityId: '507f1f77bcf86cd799439012',
            venueIds: ['507f1f77bcf86cd799439013'],
            suggestedVenueNames: ['the loft'],
            title: 'Band',
          },
          user: {
            userId: '507f1f77bcf86cd799439088',
            tgUser: { id: 1, first_name: 'A' },
            isAdmin: false,
          },
        }),
      ).rejects.toThrow(/must not duplicate selected Venues/);
      expect(
        gigCandidateRepositoryMock.createGigCandidate,
      ).not.toHaveBeenCalled();
    });

    it.each([
      {
        condition: 'matches the start date',
        endDate: '2026-08-01',
        hasEndDate: false,
      },
      {
        condition: 'is after the start date',
        endDate: '2026-08-02',
        hasEndDate: true,
      },
    ])(
      'should normalize the saved end date when it $condition',
      async ({ endDate, hasEndDate }) => {
        const expectedGigDraft: GigCandidateGigDraft = {
          communityIds: ['507f1f77bcf86cd799439011'],
          title: 'Band',
          date: Date.UTC(2026, 7, 1),
        };
        if (hasEndDate)
          expectedGigDraft.endDate = Date.parse(`${endDate}T00:00:00.000Z`);
        const created = buildGigCandidate({
          localityId: '507f1f77bcf86cd799439012',
          gigDraft: expectedGigDraft,
        });
        gigCandidateRepositoryMock.createId.mockReturnValue(created.id);
        gigCandidateRepositoryMock.createGigCandidate.mockResolvedValue(
          created,
        );
        telegramServiceMock.sendGigCandidateIntakePost.mockResolvedValue(
          undefined,
        );

        await service.createPublicGigCandidate({
          gig: {
            communityId: '507f1f77bcf86cd799439011',
            localityId: '507f1f77bcf86cd799439012',
            title: 'Band',
            date: '2026-08-01',
            endDate,
          },
          user: {
            userId: '66a000000000000000000000001',
            tgUser: { id: 1, first_name: 'A' },
            isAdmin: false,
          },
        });

        expect(
          gigCandidateRepositoryMock.createGigCandidate,
        ).toHaveBeenCalledWith(
          expect.objectContaining({ gigDraft: expectedGigDraft }),
        );
      },
    );

    it('should throw BadRequestException when title is missing', async () => {
      await expect(
        service.createPublicGigCandidate({
          gig: {
            communityId: '507f1f77bcf86cd799439011',
            localityId: '507f1f77bcf86cd799439012',
            title: '',
            date: '2026-08-01',
          },
          user: {
            userId: '66a000000000000000000000001',
            tgUser: { id: 1, first_name: 'A' },
            isAdmin: false,
          },
          posterFile: undefined,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('should create a public Gig Candidate without date', async () => {
      const created = buildGigCandidate({
        localityId: '507f1f77bcf86cd799439012',
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          title: 'Band',
        },
      });
      gigCandidateRepositoryMock.createId.mockReturnValue(created.id);
      gigCandidateRepositoryMock.createGigCandidate.mockResolvedValue(created);
      telegramServiceMock.sendGigCandidateIntakePost.mockResolvedValue(
        undefined,
      );

      await service.createPublicGigCandidate({
        gig: {
          communityId: '507f1f77bcf86cd799439011',
          localityId: '507f1f77bcf86cd799439012',
          title: 'Band',
        },
        user: {
          userId: '66a000000000000000000000001',
          tgUser: { id: 1, first_name: 'A' },
          isAdmin: false,
        },
      });

      const createParams =
        gigCandidateRepositoryMock.createGigCandidate.mock.calls[0]?.[0];
      expect(createParams?.gigDraft).not.toHaveProperty('date');
    });

    it('should reject End Date without Date', async () => {
      await expect(
        service.createPublicGigCandidate({
          gig: {
            communityId: '507f1f77bcf86cd799439011',
            localityId: '507f1f77bcf86cd799439012',
            title: 'Band',
            endDate: '2026-08-02',
          },
          user: {
            userId: '66a000000000000000000000001',
            tgUser: { id: 1, first_name: 'A' },
            isAdmin: false,
          },
        }),
      ).rejects.toThrow(/date is required when endDate is provided/);
    });

    it('should reject a Venue outside the selected Locality', async () => {
      venueServiceMock.getActiveVenueSelection.mockResolvedValueOnce({
        locality: {
          id: '507f1f77bcf86cd799439099',
          countryIso: 'ES',
          name: 'Girona',
          aliases: [],
          timeZone: 'Europe/Madrid',
        },
        venues: [],
      });

      await expect(
        service.createPublicGigCandidate({
          gig: {
            communityId: '507f1f77bcf86cd799439011',
            localityId: '507f1f77bcf86cd799439012',
            venueIds: ['507f1f77bcf86cd799439013'],
            title: 'Band',
            date: '2026-08-01',
          },
          user: {
            userId: '66a000000000000000000000001',
            tgUser: { id: 1, first_name: 'A' },
            isAdmin: false,
          },
        }),
      ).rejects.toThrow(/selected Locality/);
      expect(
        gigCandidateRepositoryMock.createGigCandidate,
      ).not.toHaveBeenCalled();
    });

    it('should store selected Venue ids instead of the transient Locality id', async () => {
      const created = buildGigCandidate({
        source: {
          type: GigSourceType.User,
          userId: '66a000000000000000000000001',
          origin: { type: GigSourceUserOriginType.Form },
        },
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          venueIds: ['507f1f77bcf86cd799439013', '507f1f77bcf86cd799439014'],
          title: 'Band',
          date: Date.parse('2026-08-01T00:00:00.000Z'),
        },
      });
      gigCandidateRepositoryMock.createId.mockReturnValue(created.id);
      gigCandidateRepositoryMock.createGigCandidate.mockResolvedValue(created);
      telegramServiceMock.sendGigCandidateIntakePost.mockResolvedValue(
        undefined,
      );

      await service.createPublicGigCandidate({
        gig: {
          communityId: '507f1f77bcf86cd799439011',
          localityId: '507f1f77bcf86cd799439012',
          venueIds: ['507f1f77bcf86cd799439013', '507f1f77bcf86cd799439014'],
          title: 'Band',
          date: '2026-08-01',
        },
        user: {
          userId: '66a000000000000000000000001',
          tgUser: { id: 1, first_name: 'A' },
          isAdmin: false,
        },
      });

      expect(
        gigCandidateRepositoryMock.createGigCandidate,
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          gigDraft: expect.objectContaining({
            venueIds: ['507f1f77bcf86cd799439013', '507f1f77bcf86cd799439014'],
          }),
        }),
      );
      expect(venueServiceMock.getActiveVenueSelection).toHaveBeenCalledWith([
        '507f1f77bcf86cd799439013',
        '507f1f77bcf86cd799439014',
      ]);
      const createParams =
        gigCandidateRepositoryMock.createGigCandidate.mock.calls[0]?.[0];
      expect(createParams).not.toHaveProperty('localityId');
    });

    it('should translate a missing Locality into a request error', async () => {
      localityServiceMock.getLocalityById.mockRejectedValueOnce(
        new NotFoundException('Locality does not exist'),
      );

      await expect(
        service.createPublicGigCandidate({
          gig: {
            communityId: '507f1f77bcf86cd799439011',
            localityId: '507f1f77bcf86cd799439012',
            title: 'Band',
            date: '2026-08-01',
          },
          user: {
            userId: '66a000000000000000000000001',
            tgUser: { id: 1, first_name: 'A' },
            isAdmin: false,
          },
        }),
      ).rejects.toThrow(/existing Locality/);
    });

    it('should throw BadRequestException when date is not YYYY-MM-DD', async () => {
      await expect(
        service.createPublicGigCandidate({
          gig: {
            communityId: '507f1f77bcf86cd799439011',
            localityId: '507f1f77bcf86cd799439012',
            title: 'Band',
            date: '01-08-2026',
          },
          user: {
            userId: '66a000000000000000000000001',
            tgUser: { id: 1, first_name: 'A' },
            isAdmin: false,
          },
          posterFile: undefined,
        }),
      ).rejects.toThrow(/date must be in YYYY-MM-DD/);
    });

    it('should throw BadRequestException when date does not exist in the calendar', async () => {
      await expect(
        service.createPublicGigCandidate({
          gig: {
            communityId: '507f1f77bcf86cd799439011',
            localityId: '507f1f77bcf86cd799439012',
            title: 'Band',
            date: '2026-02-31',
          },
          user: {
            userId: '66a000000000000000000000001',
            tgUser: { id: 1, first_name: 'A' },
            isAdmin: false,
          },
          posterFile: undefined,
        }),
      ).rejects.toThrow(/date must be a valid date/);
    });

    it('should throw BadRequestException when endDate is before date', async () => {
      await expect(
        service.createPublicGigCandidate({
          gig: {
            communityId: '507f1f77bcf86cd799439011',
            localityId: '507f1f77bcf86cd799439012',
            title: 'Band',
            date: '2026-08-10',
            endDate: '2026-08-09',
          },
          user: {
            userId: '66a000000000000000000000001',
            tgUser: { id: 1, first_name: 'A' },
            isAdmin: false,
          },
          posterFile: undefined,
        }),
      ).rejects.toThrow(/endDate must be on or after date/);
    });

    it('should reject posterUrl while external poster downloads are disabled', async () => {
      await expect(
        service.createPublicGigCandidate({
          gig: {
            communityId: '507f1f77bcf86cd799439011',
            localityId: '507f1f77bcf86cd799439012',
            title: 'Band',
            date: '2026-08-01',
            posterUrl: 'https://cdn.example/poster.jpg',
          },
          user: {
            userId: '66a000000000000000000000001',
            tgUser: { id: 1, first_name: 'A' },
            isAdmin: false,
          },
          posterFile: undefined,
        }),
      ).rejects.toThrow(/posterUrl is temporarily disabled/);
    });

    it('should throw BadRequestException when ticketsUrl is invalid', async () => {
      await expect(
        service.createPublicGigCandidate({
          gig: {
            communityId: '507f1f77bcf86cd799439011',
            localityId: '507f1f77bcf86cd799439012',
            title: 'Band',
            date: '2026-08-01',
            ticketsUrl: 'not-a-url',
          },
          user: {
            userId: '66a000000000000000000000001',
            tgUser: { id: 1, first_name: 'A' },
            isAdmin: false,
          },
          posterFile: undefined,
        }),
      ).rejects.toThrow(/ticketsUrl must be a valid URL/);
    });

    it('should reject a title longer than 300 characters', async () => {
      await expect(
        service.createPublicGigCandidate({
          gig: {
            communityId: '507f1f77bcf86cd799439011',
            localityId: '507f1f77bcf86cd799439012',
            title: 'A'.repeat(301),
            date: '2026-08-01',
          },
          user: {
            userId: '66a000000000000000000000001',
            tgUser: { id: 1, first_name: 'A' },
            isAdmin: false,
          },
          posterFile: undefined,
        }),
      ).rejects.toThrow(/title must contain at most 300 characters/);
    });

    it('should accept a one-character title and include it in submitted feedback', async () => {
      const created: GigCandidate = {
        id: '507f1f77bcf86cd799439099',
        localityId: '507f1f77bcf86cd799439012',
        source: {
          type: GigSourceType.User,
          userId: '66a000000000000000000000099',
          origin: { type: GigSourceUserOriginType.Form },
        },
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          title: 'B',
          date: Date.parse('2026-08-01T00:00:00.000Z'),
        },
        version: 0,
        status: GigCandidateStatus.New,
        posts: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      gigCandidateRepositoryMock.createId.mockReturnValue(created.id);
      gigCandidateRepositoryMock.createGigCandidate.mockResolvedValue(created);
      telegramServiceMock.sendGigCandidateIntakePost.mockResolvedValue(
        undefined,
      );

      const result = await service.createPublicGigCandidate({
        gig: {
          communityId: '507f1f77bcf86cd799439011',
          localityId: '507f1f77bcf86cd799439012',
          title: 'B',
          date: '2026-08-01',
        },
        user: {
          userId: '66a000000000000000000000099',
          tgUser: {
            id: 99,
            username: 'fan',
            first_name: 'Fan',
            last_name: 'User',
          },
          isAdmin: false,
        },
        posterFile: undefined,
      });

      expect(
        gigCandidateRepositoryMock.createGigCandidate,
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          gigCandidateId: created.id,
          status: GigCandidateStatus.New,
          source: {
            type: GigSourceType.User,
            userId: '66a000000000000000000000099',
            origin: { type: GigSourceUserOriginType.Form },
          },
          gigDraft: expect.objectContaining({
            title: 'B',
          }),
          localityId: '507f1f77bcf86cd799439012',
        }),
      );
      const createParams =
        gigCandidateRepositoryMock.createGigCandidate.mock.calls[0]?.[0];
      expect(createParams?.gigDraft).not.toHaveProperty('poster');
      expect(result).toEqual({ id: created.id });
      expect(gigPosterServiceMock.upload).not.toHaveBeenCalled();
      expect(
        telegramServiceMock.sendGigCandidateIntakePost,
      ).toHaveBeenCalledWith({
        gigCandidate: created,
        location: {
          locality: expect.objectContaining({
            id: '507f1f77bcf86cd799439012',
            name: 'Barcelona',
          }),
          venues: [],
        },
        posterFile: undefined,
      });
      expect(telegramServiceMock.sendGigCandidateFeedback).toHaveBeenCalledWith(
        {
          kind: 'submitted',
          subject: { type: 'gigTitle', title: 'B' },
          chatId: '42',
        },
      );
    });

    it('should append Intake post when Telegram returns a message', async () => {
      const created: GigCandidate = {
        id: '507f1f77bcf86cd799439099',
        source: {
          type: GigSourceType.User,
          userId: '66a000000000000000000000001',
          origin: { type: GigSourceUserOriginType.Form },
        },
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          title: 'Band',
          date: Date.parse('2026-08-01T00:00:00.000Z'),
          poster: { bucketPath: 'gigs/ug' },
        },
        version: 0,
        status: GigCandidateStatus.New,
        posts: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      gigCandidateRepositoryMock.createId.mockReturnValue(created.id);
      gigPosterServiceMock.upload.mockResolvedValue({
        storedPoster: created.gigDraft.poster,
        posterFile: {
          buffer: Buffer.from('poster'),
          mimetype: 'image/jpeg',
          filename: 'poster.jpg',
        },
      });
      gigCandidateRepositoryMock.createGigCandidate.mockResolvedValue(created);
      telegramServiceMock.sendGigCandidateIntakePost.mockResolvedValue({
        messageId: 55,
        chatId: -200,
        sentAtSeconds: 1_700_000_000,
        fileId: 'photo-1',
      });
      gigCandidateRepositoryMock.appendGigCandidatePostIfAbsent.mockResolvedValue(
        {
          ...created,
          version: 1,
        },
      );

      await service.createPublicGigCandidate({
        gig: {
          communityId: '507f1f77bcf86cd799439011',
          localityId: '507f1f77bcf86cd799439012',
          title: 'Band',
          date: '2026-08-01',
        },
        user: {
          userId: '66a000000000000000000000001',
          tgUser: { id: 1, first_name: 'A' },
          isAdmin: false,
        },
        posterFile: {
          buffer: Buffer.from('poster'),
          mimetype: 'image/jpeg',
        },
      });

      expect(gigPosterServiceMock.upload).toHaveBeenCalledWith({
        url: undefined,
        file: {
          buffer: Buffer.from('poster'),
          mimetype: 'image/jpeg',
        },
        context: {
          date: Date.parse('2026-08-01T00:00:00.000Z'),
          localityName: 'Barcelona',
          countryIso: 'ES',
          publicId: `gc-${created.id}`,
        },
      });
      expect(
        gigCandidateRepositoryMock.appendGigCandidatePostIfAbsent,
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          gigCandidateId: created.id,
          expectedVersion: 0,
          post: expect.objectContaining({
            id: 55,
            chatId: -200,
            fileId: 'photo-1',
            type: PostType.Intake,
          }),
        }),
      );
    });

    it.each([
      {
        reason: 'no active User exists',
        user: null,
      },
      {
        reason: 'the active User has no Telegram identity',
        user: {
          id: '66a000000000000000000000001',
          status: 'active',
          roles: [],
          identities: [],
          createdAt: new Date('2026-08-22T10:00:00.000Z'),
          updatedAt: new Date('2026-08-22T10:00:00.000Z'),
        },
      },
    ])('should keep submission successful when $reason', async ({ user }) => {
      const created = buildGigCandidate({
        source: {
          type: GigSourceType.User,
          userId: '66a000000000000000000000001',
          origin: { type: GigSourceUserOriginType.Form },
        },
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          title: 'Band',
          date: Date.parse('2026-08-01T00:00:00.000Z'),
        },
      });
      gigCandidateRepositoryMock.createId.mockReturnValue(created.id);
      gigCandidateRepositoryMock.createGigCandidate.mockResolvedValue(created);
      telegramServiceMock.sendGigCandidateIntakePost.mockResolvedValue(
        undefined,
      );
      userServiceMock.findActiveUserById.mockResolvedValue(user);

      await expect(
        service.createPublicGigCandidate({
          gig: {
            communityId: '507f1f77bcf86cd799439011',
            localityId: '507f1f77bcf86cd799439012',
            title: 'Band',
            date: '2026-08-01',
          },
          user: {
            userId: '66a000000000000000000000001',
            tgUser: { id: 1, first_name: 'A' },
            isAdmin: false,
          },
          posterFile: undefined,
        }),
      ).resolves.toEqual({ id: created.id });
      expect(
        telegramServiceMock.sendGigCandidateFeedback,
      ).not.toHaveBeenCalled();
    });

    it('should keep submission successful without retrying failed feedback', async () => {
      const loggerWarnSpy = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const created = buildGigCandidate({
        source: {
          type: GigSourceType.User,
          userId: '66a000000000000000000000001',
          origin: { type: GigSourceUserOriginType.Form },
        },
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          title: 'Band',
          date: Date.parse('2026-08-01T00:00:00.000Z'),
        },
      });
      gigCandidateRepositoryMock.createId.mockReturnValue(created.id);
      gigCandidateRepositoryMock.createGigCandidate.mockResolvedValue(created);
      telegramServiceMock.sendGigCandidateIntakePost.mockResolvedValue(
        undefined,
      );
      telegramServiceMock.sendGigCandidateFeedback.mockRejectedValueOnce(
        new Error('Telegram unavailable'),
      );

      await expect(
        service.createPublicGigCandidate({
          gig: {
            communityId: '507f1f77bcf86cd799439011',
            localityId: '507f1f77bcf86cd799439012',
            title: 'Band',
            date: '2026-08-01',
          },
          user: {
            userId: '66a000000000000000000000001',
            tgUser: { id: 1, first_name: 'A' },
            isAdmin: false,
          },
          posterFile: undefined,
        }),
      ).resolves.toEqual({ id: created.id });
      expect(
        telegramServiceMock.sendGigCandidateFeedback,
      ).toHaveBeenCalledTimes(1);
      expect(loggerWarnSpy).toHaveBeenCalledWith(
        `sendGigCandidateFeedback failed for gigCandidateId=${created.id}: Telegram unavailable`,
      );
    });
  });

  describe('getByIdOrThrow', () => {
    it('should throw NotFoundException when GigCandidate does not exist', async () => {
      gigCandidateRepositoryMock.findById.mockResolvedValue(null);

      await expect(
        service.getByIdOrThrow('507f1f77bcf86cd799439099'),
      ).rejects.toThrow(/GigCandidate with ID/);
    });
  });

  describe('getLocation', () => {
    it('should return the Locality and Venues assigned to the GigCandidate', async () => {
      const gigCandidate = buildGigCandidate({
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          venueIds: ['507f1f77bcf86cd799439013'],
        },
      });
      const location = {
        locality: {
          id: '507f1f77bcf86cd799439012',
          countryIso: 'ES',
          name: 'Barcelona',
          aliases: [],
          timeZone: 'Europe/Madrid',
        },
        venues: [
          {
            id: '507f1f77bcf86cd799439013',
            localityId: '507f1f77bcf86cd799439012',
            name: 'Razzmatazz',
            aliases: [],
            isActive: true,
          },
        ],
      };
      venueServiceMock.getVenueSelections.mockResolvedValue([location]);

      await expect(service.getLocation(gigCandidate)).resolves.toEqual(
        location,
      );
      expect(venueServiceMock.getVenueSelections).toHaveBeenCalledWith([
        gigCandidate.gigDraft.venueIds,
      ]);
    });

    it('should return a direct Locality assignment without Venues', async () => {
      const gigCandidate = buildGigCandidate({
        localityId: '507f1f77bcf86cd799439012',
        gigDraft: { communityIds: ['507f1f77bcf86cd799439011'] },
      });

      await expect(service.getLocation(gigCandidate)).resolves.toEqual({
        locality: expect.objectContaining({
          id: '507f1f77bcf86cd799439012',
          name: 'Barcelona',
        }),
        venues: [],
      });
      expect(localityServiceMock.getLocalitiesByIds).toHaveBeenCalledWith([
        gigCandidate.localityId,
      ]);
    });

    it('should reject a GigCandidate with both location assignment forms', async () => {
      const gigCandidate = buildGigCandidate({
        localityId: '507f1f77bcf86cd799439012',
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          venueIds: ['507f1f77bcf86cd799439013'],
        },
      });

      await expect(service.getLocation(gigCandidate)).rejects.toThrow(
        `GigCandidate ${gigCandidate.id} has both Locality and Venue assignments.`,
      );
    });
  });

  describe('createAdminGigCandidate', () => {
    it.each([
      {
        condition: 'matches the start date',
        endDate: Date.UTC(2026, 7, 1),
        hasEndDate: false,
      },
      {
        condition: 'is after the start date',
        endDate: Date.UTC(2026, 7, 2),
        hasEndDate: true,
      },
    ])(
      'should normalize the saved end date when it $condition',
      async ({ endDate, hasEndDate }) => {
        const poster = { bucketPath: 'gigs/default.jpg' };
        const gigDraft: GigCandidateGigDraft = {
          communityIds: ['507f1f77bcf86cd799439011'],
          title: 'Band',
          date: Date.UTC(2026, 7, 1),
          endDate,
        };
        const expectedGigDraft: GigCandidateGigDraft = {
          communityIds: [...gigDraft.communityIds],
          title: gigDraft.title,
          date: gigDraft.date,
          poster,
        };
        if (hasEndDate) expectedGigDraft.endDate = endDate;
        const created = buildGigCandidate({
          status: GigCandidateStatus.Reviewing,
          gigDraft: expectedGigDraft,
        });
        gigCandidateRepositoryMock.createId.mockReturnValue(created.id);
        gigCandidateRepositoryMock.createGigCandidate.mockResolvedValue(
          created,
        );
        gigPosterServiceMock.upload.mockResolvedValue({ storedPoster: poster });
        telegramServiceMock.sendGigCandidateModerationPost.mockResolvedValue(
          undefined,
        );

        await service.createAdminGigCandidate({
          userId: '507f1f77bcf86cd799439088',
          gigDraft,
        });

        expect(
          gigCandidateRepositoryMock.createGigCandidate,
        ).toHaveBeenCalledWith(
          expect.objectContaining({ gigDraft: expectedGigDraft }),
        );
        expect(gigDraft.endDate).toBe(endDate);
      },
    );

    it('should create Reviewing GigCandidate with admin origin', async () => {
      const gigCandidateId = '507f1f77bcf86cd799439099';
      const userId = '507f1f77bcf86cd799439088';
      const created = buildGigCandidate({
        id: gigCandidateId,
        status: GigCandidateStatus.Reviewing,
        source: {
          type: GigSourceType.User,
          userId,
          origin: { type: GigSourceUserOriginType.Admin },
        },
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          title: 'Band',
          poster: { bucketPath: 'gigs/default.jpg' },
        },
      });
      gigCandidateRepositoryMock.createId.mockReturnValue(gigCandidateId);
      gigPosterServiceMock.upload.mockResolvedValue({
        storedPoster: created.gigDraft.poster!,
        posterFile: {
          buffer: Buffer.from('default poster'),
          mimetype: 'image/jpeg',
          filename: 'poster.jpg',
        },
      });
      gigCandidateRepositoryMock.createGigCandidate.mockResolvedValue(created);
      telegramServiceMock.sendGigCandidateModerationPost.mockResolvedValue(
        undefined,
      );

      await expect(
        service.createAdminGigCandidate({
          userId,
          gigDraft: {
            communityIds: ['507f1f77bcf86cd799439011'],
            title: 'Band',
          },
        }),
      ).resolves.toEqual(created);
      expect(
        gigCandidateRepositoryMock.createGigCandidate,
      ).toHaveBeenCalledWith({
        gigCandidateId,
        status: GigCandidateStatus.Reviewing,
        source: {
          type: GigSourceType.User,
          userId,
          origin: { type: GigSourceUserOriginType.Admin },
        },
        gigDraft: created.gigDraft,
      });
      expect(
        telegramServiceMock.sendGigCandidateIntakePost,
      ).not.toHaveBeenCalled();
      expect(
        telegramServiceMock.sendGigCandidateModerationPost,
      ).toHaveBeenCalledWith({
        gigCandidate: created,
        location: undefined,
        posterFile: {
          buffer: Buffer.from('default poster'),
          filename: 'poster.jpg',
          contentType: 'image/jpeg',
        },
      });
    });

    it('should persist a direct Locality assignment when no Venue is selected', async () => {
      const gigCandidateId = '507f1f77bcf86cd799439099';
      const localityId = '507f1f77bcf86cd799439012';
      const created = buildGigCandidate({
        id: gigCandidateId,
        localityId,
        status: GigCandidateStatus.Reviewing,
        source: {
          type: GigSourceType.User,
          userId: '507f1f77bcf86cd799439088',
          origin: { type: GigSourceUserOriginType.Admin },
        },
      });
      gigCandidateRepositoryMock.createId.mockReturnValue(gigCandidateId);
      gigPosterServiceMock.upload.mockResolvedValue({
        storedPoster: { bucketPath: 'gigs/default.jpg' },
        posterFile: {
          buffer: Buffer.from('default poster'),
          mimetype: 'image/jpeg',
          filename: 'poster.jpg',
        },
      });
      gigCandidateRepositoryMock.createGigCandidate.mockResolvedValue(created);
      telegramServiceMock.sendGigCandidateModerationPost.mockResolvedValue(
        undefined,
      );

      await service.createAdminGigCandidate({
        userId: '507f1f77bcf86cd799439088',
        localityId,
        gigDraft: { communityIds: ['507f1f77bcf86cd799439011'] },
      });

      expect(localityServiceMock.getLocalityById).toHaveBeenCalledWith(
        localityId,
      );
      expect(
        gigCandidateRepositoryMock.createGigCandidate,
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          localityId,
          gigDraft: expect.not.objectContaining({
            venueIds: expect.anything(),
          }),
        }),
      );
    });

    it('should persist active Venues instead of a direct Locality assignment', async () => {
      const gigCandidateId = '507f1f77bcf86cd799439099';
      const localityId = '507f1f77bcf86cd799439012';
      const venueId = '507f1f77bcf86cd799439013';
      const venue = {
        id: venueId,
        localityId,
        name: 'Sala Apolo',
        aliases: [],
        isActive: true,
      };
      const created = buildGigCandidate({
        id: gigCandidateId,
        status: GigCandidateStatus.Reviewing,
        source: {
          type: GigSourceType.User,
          userId: '507f1f77bcf86cd799439088',
          origin: { type: GigSourceUserOriginType.Admin },
        },
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          venueIds: [venueId],
        },
      });
      const location = {
        locality: {
          id: localityId,
          countryIso: 'ES',
          name: 'Barcelona',
          aliases: [],
          timeZone: 'Europe/Madrid',
        },
        venues: [venue],
      };
      venueServiceMock.getActiveVenueSelection.mockResolvedValue(location);
      venueServiceMock.getVenueSelections.mockResolvedValue([location]);
      gigCandidateRepositoryMock.createId.mockReturnValue(gigCandidateId);
      gigPosterServiceMock.upload.mockResolvedValue({
        storedPoster: { bucketPath: 'gigs/default.jpg' },
        posterFile: {
          buffer: Buffer.from('default poster'),
          mimetype: 'image/jpeg',
          filename: 'poster.jpg',
        },
      });
      gigCandidateRepositoryMock.createGigCandidate.mockResolvedValue(created);
      telegramServiceMock.sendGigCandidateModerationPost.mockResolvedValue(
        undefined,
      );

      await service.createAdminGigCandidate({
        userId: '507f1f77bcf86cd799439088',
        localityId,
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          venueIds: [venueId],
        },
      });

      expect(venueServiceMock.getActiveVenueSelection).toHaveBeenCalledWith([
        venueId,
      ]);
      expect(
        gigCandidateRepositoryMock.createGigCandidate,
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          gigDraft: expect.objectContaining({ venueIds: [venueId] }),
        }),
      );
      expect(
        gigCandidateRepositoryMock.createGigCandidate.mock.calls[0]?.[0],
      ).not.toHaveProperty('localityId');
      expect(
        telegramServiceMock.sendGigCandidateModerationPost,
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          gigCandidate: created,
          location,
        }),
      );
    });

    it('should reject Venues from a different Locality', async () => {
      venueServiceMock.getActiveVenueSelection.mockResolvedValue({
        locality: {
          id: '507f1f77bcf86cd799439099',
          countryIso: 'ES',
          name: 'Madrid',
          aliases: [],
          timeZone: 'Europe/Madrid',
        },
        venues: [],
      });

      await expect(
        service.createAdminGigCandidate({
          userId: '507f1f77bcf86cd799439088',
          localityId: '507f1f77bcf86cd799439012',
          gigDraft: {
            communityIds: ['507f1f77bcf86cd799439011'],
            venueIds: ['507f1f77bcf86cd799439013'],
          },
        }),
      ).rejects.toThrow(/selected Locality/);
      expect(
        gigCandidateRepositoryMock.createGigCandidate,
      ).not.toHaveBeenCalled();
    });

    it('should reject an inactive Community before creating an admin GigCandidate', async () => {
      communityServiceMock.requireActiveCommunityIds.mockRejectedValueOnce(
        new BadRequestException(
          'communityIds must reference active Communities',
        ),
      );

      await expect(
        service.createAdminGigCandidate({
          userId: '507f1f77bcf86cd799439088',
          gigDraft: {
            communityIds: ['507f1f77bcf86cd799439011'],
            title: 'Band',
          },
        }),
      ).rejects.toThrow(BadRequestException);
      expect(gigPosterServiceMock.upload).not.toHaveBeenCalled();
      expect(
        gigCandidateRepositoryMock.createGigCandidate,
      ).not.toHaveBeenCalled();
    });

    it.each([
      { communityIds: [] },
      { communityIds: ['invalid'] },
      {
        communityIds: ['507f1f77bcf86cd799439011', '507F1F77BCF86CD799439011'],
      },
    ])(
      'should reject invalid Community assignments %# before creating an admin GigCandidate',
      async ({ communityIds }) => {
        communityServiceMock.requireActiveCommunityIds.mockRejectedValueOnce(
          new BadRequestException('Invalid Community assignments'),
        );
        await expect(
          service.createAdminGigCandidate({
            userId: '507f1f77bcf86cd799439088',
            gigDraft: { communityIds, title: 'Band' },
          }),
        ).rejects.toThrow(BadRequestException);
        expect(
          communityServiceMock.requireActiveCommunityIds,
        ).toHaveBeenCalledWith(communityIds);
        expect(gigPosterServiceMock.upload).not.toHaveBeenCalled();
        expect(
          gigCandidateRepositoryMock.createGigCandidate,
        ).not.toHaveBeenCalled();
      },
    );

    it('should send admin lifecycle feedback only when enabled', async () => {
      const created = buildGigCandidate({
        status: GigCandidateStatus.Reviewing,
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          title: 'Band',
          poster: { bucketPath: 'gigs/default.jpg' },
        },
        source: {
          type: GigSourceType.User,
          userId: '507f1f77bcf86cd799439088',
          origin: { type: GigSourceUserOriginType.Admin },
        },
      });
      gigCandidateRepositoryMock.createId.mockReturnValue(created.id);
      gigPosterServiceMock.upload.mockResolvedValue({
        storedPoster: created.gigDraft.poster!,
        posterFile: {
          buffer: Buffer.from('default poster'),
          filename: 'poster.jpg',
          mimetype: 'image/jpeg',
        },
      });
      gigCandidateRepositoryMock.createGigCandidate.mockResolvedValue(created);
      telegramServiceMock.sendGigCandidateModerationPost.mockResolvedValue(
        undefined,
      );
      userServiceMock.findActiveUserById.mockResolvedValue({
        id: '507f1f77bcf86cd799439088',
        status: 'active',
        roles: [UserRole.Admin],
        identities: [
          {
            type: 'messenger',
            messenger: Messenger.Telegram,
            externalUserId: '42',
          },
        ],
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      await service.createAdminGigCandidate({
        userId: '507f1f77bcf86cd799439088',
        gigDraft: { communityIds: ['507f1f77bcf86cd799439011'] },
      });
      expect(
        telegramServiceMock.sendGigCandidateFeedback,
      ).not.toHaveBeenCalled();
      expect(userServiceMock.findActiveUserById).not.toHaveBeenCalled();

      service = await createService(
        new ConfigService({
          SHOULD_SEND_GIG_SUBMISSION_FEEDBACK_TO_ADMINS: 'true',
          DEFAULT_GIG_POSTER_URL: 'https://cdn.example/default.jpg',
        }),
      );
      await service.createAdminGigCandidate({
        userId: '507f1f77bcf86cd799439088',
        gigDraft: { communityIds: ['507f1f77bcf86cd799439011'] },
      });
      expect(telegramServiceMock.sendGigCandidateFeedback).toHaveBeenCalledWith(
        {
          kind: 'acceptedForModeration',
          subject: { type: 'gigTitle', title: 'Band' },
          chatId: '42',
        },
      );
      expect(
        telegramServiceMock.sendGigCandidateFeedback,
      ).toHaveBeenCalledTimes(1);
      expect(userServiceMock.findActiveUserById).toHaveBeenCalledTimes(1);
    });

    it('should skip accepted-for-moderation feedback when the title and source message are missing', async () => {
      const created = buildGigCandidate({
        status: GigCandidateStatus.Reviewing,
        source: {
          type: GigSourceType.User,
          userId: '507f1f77bcf86cd799439088',
          origin: { type: GigSourceUserOriginType.Admin },
        },
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          poster: { bucketPath: 'gigs/default.jpg' },
        },
      });
      gigCandidateRepositoryMock.createId.mockReturnValue(created.id);
      gigPosterServiceMock.upload.mockResolvedValue({
        storedPoster: created.gigDraft.poster!,
        posterFile: {
          buffer: Buffer.from('default poster'),
          filename: 'poster.jpg',
          mimetype: 'image/jpeg',
        },
      });
      gigCandidateRepositoryMock.createGigCandidate.mockResolvedValue(created);
      telegramServiceMock.sendGigCandidateModerationPost.mockResolvedValue(
        undefined,
      );
      service = await createService(
        new ConfigService({
          SHOULD_SEND_GIG_SUBMISSION_FEEDBACK_TO_ADMINS: 'true',
          DEFAULT_GIG_POSTER_URL: 'https://cdn.example/default.jpg',
        }),
      );

      await service.createAdminGigCandidate({
        userId: '507f1f77bcf86cd799439088',
        gigDraft: { communityIds: ['507f1f77bcf86cd799439011'] },
      });

      expect(
        telegramServiceMock.sendGigCandidateFeedback,
      ).not.toHaveBeenCalled();
      expect(userServiceMock.findActiveUserById).toHaveBeenCalledTimes(1);
    });

    it('should store a direct Moderation post for an admin-created GigCandidate', async () => {
      const posterFile = {
        buffer: Buffer.from('poster'),
        mimetype: 'image/jpeg',
      };
      const preparedPosterFile = {
        ...posterFile,
        filename: 'poster.jpg',
      };
      const created = buildGigCandidate({
        status: GigCandidateStatus.Reviewing,
        source: {
          type: GigSourceType.User,
          userId: '507f1f77bcf86cd799439088',
          origin: { type: GigSourceUserOriginType.Admin },
        },
      });
      const stored = buildGigCandidate({
        ...created,
        version: 1,
        posts: [
          {
            to: Messenger.Telegram,
            type: PostType.Moderation,
            date: 1_700_000_001_000,
            id: 50,
            chatId: -200,
            fileId: 'moderation-file-id',
          },
        ],
      });
      gigCandidateRepositoryMock.createId.mockReturnValue(created.id);
      gigPosterServiceMock.upload.mockResolvedValue({
        storedPoster: { bucketPath: 'gigs/gig-candidate.jpg' },
        posterFile: preparedPosterFile,
      });
      gigCandidateRepositoryMock.createGigCandidate.mockResolvedValue(created);
      telegramServiceMock.sendGigCandidateModerationPost.mockResolvedValue({
        messageId: 50,
        chatId: -200,
        sentAtSeconds: 1_700_000_001,
        fileId: 'moderation-file-id',
      });
      gigCandidateRepositoryMock.appendGigCandidatePostIfAbsent.mockResolvedValue(
        stored,
      );

      await expect(
        service.createAdminGigCandidate({
          userId: '507f1f77bcf86cd799439088',
          gigDraft: { communityIds: ['507f1f77bcf86cd799439011'] },
          posterFile,
        }),
      ).resolves.toEqual(stored);
      expect(
        telegramServiceMock.sendGigCandidateModerationPost,
      ).toHaveBeenCalledWith({
        gigCandidate: created,
        location: undefined,
        posterFile: {
          buffer: preparedPosterFile.buffer,
          filename: preparedPosterFile.filename,
          contentType: preparedPosterFile.mimetype,
        },
      });
      expect(
        gigCandidateRepositoryMock.appendGigCandidatePostIfAbsent,
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          gigCandidateId: created.id,
          expectedVersion: 0,
          post: expect.objectContaining({ type: PostType.Moderation }),
        }),
      );
    });
  });

  describe('updateAdminGigCandidateGigDraft', () => {
    const replacementVenueId = '507f1f77bcf86cd799439013';
    const replacementLocalityId = '507f1f77bcf86cd799439012';

    function arrangeVenueSuggestions(
      names: string[] | undefined,
    ): GigCandidate {
      const gigCandidate = buildGigCandidate({
        status: GigCandidateStatus.Reviewing,
        localityId: replacementLocalityId,
        gigDraft: { title: 'Band' },
      });
      if (names !== undefined) gigCandidate.suggestedVenueNames = names;
      gigCandidateRepositoryMock.findById.mockResolvedValue(gigCandidate);
      venueServiceMock.getActiveVenueSelection.mockResolvedValue({
        locality: {
          id: replacementLocalityId,
          countryIso: 'ES',
          name: 'Barcelona',
          aliases: [],
          timeZone: 'Europe/Madrid',
        },
        venues: [
          {
            id: replacementVenueId,
            localityId: replacementLocalityId,
            name: 'Sala Apolo',
            aliases: [],
            isActive: true,
          },
        ],
      });
      return gigCandidate;
    }

    it.each([
      { names: ['New Hall', 'Other Hall'], remaining: ['Other Hall'] },
      { names: ['New Hall'], remaining: [] },
    ])(
      'should save selected IDs and remaining suggestions together when $names are moderated',
      async ({ names, remaining }) => {
        const gigCandidate = arrangeVenueSuggestions(names);
        const updatedGigCandidate = buildGigCandidate({
          status: GigCandidateStatus.Reviewing,
          version: 1,
          gigDraft: { title: 'Band', venueIds: [replacementVenueId] },
        });
        if (remaining.length > 0)
          updatedGigCandidate.suggestedVenueNames = remaining;
        gigCandidateRepositoryMock.updateGigCandidateGigDraft.mockResolvedValue(
          updatedGigCandidate,
        );

        const result = await service.updateAdminGigCandidateGigDraft({
          gigCandidateId: gigCandidate.id,
          expectedVersion: 0,
          localityId: replacementLocalityId,
          gigDraft: {
            communityIds: ['507f1f77bcf86cd799439011'],
            title: 'Band',
            venueIds: [replacementVenueId],
          },
          venueSuggestionReplacements: [
            { suggestedVenueName: 'New Hall', venueId: replacementVenueId },
          ],
        });

        expect(
          gigCandidateRepositoryMock.updateGigCandidateGigDraft,
        ).toHaveBeenCalledWith(
          expect.objectContaining({
            expectedVersion: 0,
            gigDraft: expect.objectContaining({
              venueIds: [replacementVenueId],
            }),
            suggestedVenueNames: remaining,
          }),
        );
        if (remaining.length === 0)
          expect(result).not.toHaveProperty('suggestedVenueNames');
        else expect(result.suggestedVenueNames).toEqual(remaining);
      },
    );

    it.each([
      { names: ['New Hall', 'Other Hall'], remaining: ['Other Hall'] },
      { names: ['New Hall'], remaining: [] },
    ])(
      'should remove a pending suggestion without a replacement when the suggestions are $names',
      async ({ names, remaining }) => {
        const gigCandidate = arrangeVenueSuggestions(names);
        const updatedGigCandidate = buildGigCandidate({
          status: GigCandidateStatus.Reviewing,
          version: 1,
        });
        if (remaining.length > 0)
          updatedGigCandidate.suggestedVenueNames = remaining;
        gigCandidateRepositoryMock.updateGigCandidateGigDraft.mockResolvedValue(
          updatedGigCandidate,
        );

        const result = await service.updateAdminGigCandidateGigDraft({
          gigCandidateId: gigCandidate.id,
          expectedVersion: 0,
          localityId: replacementLocalityId,
          gigDraft: { communityIds: ['507f1f77bcf86cd799439011'] },
          removedVenueSuggestionNames: ['New Hall'],
        });

        expect(
          gigCandidateRepositoryMock.updateGigCandidateGigDraft,
        ).toHaveBeenCalledWith(
          expect.objectContaining({
            expectedVersion: 0,
            suggestedVenueNames: remaining,
          }),
        );
        expect(venueServiceMock.getActiveVenueSelection).not.toHaveBeenCalled();
        if (remaining.length === 0)
          expect(result).not.toHaveProperty('suggestedVenueNames');
        else expect(result.suggestedVenueNames).toEqual(remaining);
      },
    );

    it('should save replacements and removals together while preserving other suggestions', async () => {
      const gigCandidate = arrangeVenueSuggestions([
        'New Hall',
        'Old Hall',
        'Other Hall',
      ]);
      gigCandidateRepositoryMock.updateGigCandidateGigDraft.mockResolvedValue(
        gigCandidate,
      );

      await service.updateAdminGigCandidateGigDraft({
        gigCandidateId: gigCandidate.id,
        expectedVersion: 0,
        localityId: replacementLocalityId,
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          venueIds: [replacementVenueId],
        },
        venueSuggestionReplacements: [
          { suggestedVenueName: 'New Hall', venueId: replacementVenueId },
        ],
        removedVenueSuggestionNames: ['Old Hall'],
      });

      expect(
        gigCandidateRepositoryMock.updateGigCandidateGigDraft,
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          gigDraft: expect.objectContaining({ venueIds: [replacementVenueId] }),
          suggestedVenueNames: ['Other Hall'],
        }),
      );
    });

    it.each([
      {
        names: undefined,
        removed: ['New Hall'],
        replacements: [],
        message: 'no pending venue suggestions',
      },
      {
        names: ['New Hall'],
        removed: ['Unknown Hall'],
        replacements: [],
        message: 'unique pending suggestions',
      },
      {
        names: ['New Hall'],
        removed: ['New Hall', 'New Hall'],
        replacements: [],
        message: 'unique pending suggestions',
      },
      {
        names: ['New Hall'],
        removed: ['New Hall'],
        replacements: [
          { suggestedVenueName: 'New Hall', venueId: replacementVenueId },
        ],
        message: 'not being replaced',
      },
    ])(
      'should reject removals without writes when they fail with $message',
      async ({ names, removed, replacements, message }) => {
        const gigCandidate = arrangeVenueSuggestions(names);

        const result = service.updateAdminGigCandidateGigDraft({
          gigCandidateId: gigCandidate.id,
          expectedVersion: 0,
          localityId: replacementLocalityId,
          gigDraft: {
            communityIds: ['507f1f77bcf86cd799439011'],
            venueIds: [replacementVenueId],
          },
          venueSuggestionReplacements: replacements,
          removedVenueSuggestionNames: removed,
        });

        await expect(result).rejects.toBeInstanceOf(BadRequestException);
        await expect(result).rejects.toThrow(message);
        expect(
          gigCandidateRepositoryMock.updateGigCandidateGigDraft,
        ).not.toHaveBeenCalled();
      },
    );

    it('should allow approval after the last venue suggestion has been replaced', async () => {
      const gigCandidate = arrangeVenueSuggestions(['New Hall']);
      const gigDraft: GigCandidateGigDraft = {
        communityIds: ['507f1f77bcf86cd799439011'],
        venueIds: [replacementVenueId],
        title: 'Band',
        date: Date.UTC(2026, 8, 1),
        ticketsUrl: 'https://tickets.example/band',
        poster: { bucketPath: 'gigs/poster.jpg' },
      };
      const updatedGigCandidate = buildGigCandidate({
        status: GigCandidateStatus.Reviewing,
        version: 1,
        gigDraft,
      });
      gigCandidateRepositoryMock.updateGigCandidateGigDraft.mockResolvedValue(
        updatedGigCandidate,
      );
      const gig = buildGigApprovalResult({
        venueIds: [replacementVenueId],
        title: 'Band',
        date: Date.UTC(2026, 8, 1),
      });
      approvalTransactionMock.findGigCandidateById.mockResolvedValue(
        updatedGigCandidate,
      );
      approvalTransactionMock.createGigId.mockReturnValue(gig.id);
      approvalTransactionMock.isGigPublicIdTaken.mockResolvedValue(false);
      approvalTransactionMock.approveGigCandidate.mockResolvedValue(
        buildGigCandidate({
          status: GigCandidateStatus.Approved,
          version: 2,
          gigDraft,
          gigId: gig.id,
          approvedAt: new Date('2026-09-01T10:00:00Z'),
          approvedByUserId: '507f1f77bcf86cd799439077',
        }),
      );
      approvalTransactionMock.createGig.mockResolvedValue(gig);
      vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

      const updated = await service.updateAdminGigCandidateGigDraft({
        gigCandidateId: gigCandidate.id,
        expectedVersion: 0,
        localityId: replacementLocalityId,
        gigDraft,
        venueSuggestionReplacements: [
          { suggestedVenueName: 'New Hall', venueId: replacementVenueId },
        ],
      });
      const result = await approvalService.approveGigCandidate({
        gigCandidateId: updated.id,
        expectedVersion: updated.version,
        approvedByUserId: '507f1f77bcf86cd799439077',
      });

      expect(result).toEqual(gig);
    });

    it('should retain pending suggestions when the admin saves an unrelated draft edit', async () => {
      const gigCandidate = arrangeVenueSuggestions(['New Hall']);
      gigCandidateRepositoryMock.updateGigCandidateGigDraft.mockResolvedValue({
        ...gigCandidate,
        version: 1,
      });

      await service.updateAdminGigCandidateGigDraft({
        gigCandidateId: gigCandidate.id,
        expectedVersion: 0,
        localityId: replacementLocalityId,
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          title: 'Edited title',
        },
      });

      expect(
        gigCandidateRepositoryMock.updateGigCandidateGigDraft.mock
          .calls[0]?.[0],
      ).not.toHaveProperty('suggestedVenueNames');
    });

    it.each([
      {
        names: undefined,
        replacements: [
          { suggestedVenueName: 'New Hall', venueId: replacementVenueId },
        ],
        message: 'no pending venue suggestions',
      },
      {
        names: ['New Hall'],
        replacements: [
          { suggestedVenueName: 'Unknown', venueId: replacementVenueId },
        ],
        message: 'unique pending suggestions',
      },
      {
        names: ['New Hall'],
        replacements: [
          { suggestedVenueName: 'New Hall', venueId: replacementVenueId },
          { suggestedVenueName: 'New Hall', venueId: replacementVenueId },
        ],
        message: 'unique pending suggestions',
      },
      {
        names: ['New Hall'],
        replacements: [
          {
            suggestedVenueName: 'New Hall',
            venueId: '507f1f77bcf86cd799439014',
          },
        ],
        message: 'included in gigDraft.venueIds',
      },
    ])(
      'should reject a replacement without writes when it fails with $message',
      async ({ names, replacements, message }) => {
        const gigCandidate = arrangeVenueSuggestions(names);

        const result = service.updateAdminGigCandidateGigDraft({
          gigCandidateId: gigCandidate.id,
          expectedVersion: 0,
          localityId: replacementLocalityId,
          gigDraft: {
            communityIds: ['507f1f77bcf86cd799439011'],
            venueIds: [replacementVenueId],
          },
          venueSuggestionReplacements: replacements,
        });

        await expect(result).rejects.toBeInstanceOf(BadRequestException);
        await expect(result).rejects.toThrow(message);
        expect(
          gigCandidateRepositoryMock.updateGigCandidateGigDraft,
        ).not.toHaveBeenCalled();
        expect(gigPosterServiceMock.upload).not.toHaveBeenCalled();
      },
    );

    it('should reject a stale replacement before changing the draft or suggestions', async () => {
      const gigCandidate = arrangeVenueSuggestions(['New Hall']);
      gigCandidateRepositoryMock.findById.mockResolvedValue({
        ...gigCandidate,
        version: 1,
      });

      const result = service.updateAdminGigCandidateGigDraft({
        gigCandidateId: gigCandidate.id,
        expectedVersion: 0,
        localityId: replacementLocalityId,
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          venueIds: [replacementVenueId],
        },
        venueSuggestionReplacements: [
          { suggestedVenueName: 'New Hall', venueId: replacementVenueId },
        ],
      });

      await expect(result).rejects.toMatchObject({
        name: 'GigCandidateConflictError',
        reason: 'versionConflict',
      });
      expect(
        gigCandidateRepositoryMock.updateGigCandidateGigDraft,
      ).not.toHaveBeenCalled();
    });

    it('should report a concurrent replacement without refreshing Telegram posts when the conditional write fails', async () => {
      const gigCandidate = arrangeVenueSuggestions(['New Hall']);
      gigCandidateRepositoryMock.findById
        .mockReset()
        .mockResolvedValueOnce(gigCandidate)
        .mockResolvedValueOnce(gigCandidate)
        .mockResolvedValueOnce({ ...gigCandidate, version: 1 });
      gigCandidateRepositoryMock.updateGigCandidateGigDraft.mockResolvedValue(
        null,
      );

      const result = service.updateAdminGigCandidateGigDraft({
        gigCandidateId: gigCandidate.id,
        expectedVersion: 0,
        localityId: replacementLocalityId,
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          venueIds: [replacementVenueId],
        },
        venueSuggestionReplacements: [
          { suggestedVenueName: 'New Hall', venueId: replacementVenueId },
        ],
      });

      await expect(result).rejects.toMatchObject({
        name: 'GigCandidateConflictError',
        reason: 'versionConflict',
      });
      expect(telegramServiceMock.editGigCandidatePost).not.toHaveBeenCalled();
    });

    it.each([
      {
        condition: 'matches the start date',
        date: Date.UTC(2026, 7, 1),
        endDate: Date.UTC(2026, 7, 1),
        hasEndDate: false,
      },
      {
        condition: 'is after the start date',
        date: Date.UTC(2026, 7, 1),
        endDate: Date.UTC(2026, 7, 2),
        hasEndDate: true,
      },
      {
        condition: 'has no start date',
        date: undefined,
        endDate: Date.UTC(2026, 7, 2),
        hasEndDate: true,
      },
    ])(
      'should normalize the saved end date when it $condition',
      async ({ date, endDate, hasEndDate }) => {
        const gigDraft: GigCandidateGigDraft = {
          communityIds: ['507f1f77bcf86cd799439011'],
          title: 'Band',
          endDate,
        };
        const expectedGigDraft: GigCandidateGigDraft = {
          communityIds: [...gigDraft.communityIds],
          title: gigDraft.title,
        };
        if (date !== undefined) {
          gigDraft.date = date;
          expectedGigDraft.date = date;
        }
        if (hasEndDate) expectedGigDraft.endDate = endDate;
        const reviewing = buildGigCandidate({
          status: GigCandidateStatus.Reviewing,
          gigDraft: {
            date: Date.UTC(2026, 7, 1),
            endDate: Date.UTC(2026, 7, 3),
          },
        });
        const updated = buildGigCandidate({
          status: GigCandidateStatus.Reviewing,
          version: 1,
          gigDraft: expectedGigDraft,
        });
        gigCandidateRepositoryMock.findById.mockResolvedValue(reviewing);
        gigCandidateRepositoryMock.updateGigCandidateGigDraft.mockResolvedValue(
          updated,
        );

        await service.updateAdminGigCandidateGigDraft({
          gigCandidateId: reviewing.id,
          expectedVersion: 0,
          gigDraft,
        });

        expect(
          gigCandidateRepositoryMock.updateGigCandidateGigDraft,
        ).toHaveBeenCalledWith(
          expect.objectContaining({ gigDraft: expectedGigDraft }),
        );
        expect(gigDraft.endDate).toBe(endDate);
      },
    );

    it('should preserve stored poster when update has no new poster input', async () => {
      const poster = { bucketPath: 'gigCandidate/poster.jpg' };
      const reviewing = buildGigCandidate({
        status: GigCandidateStatus.Reviewing,
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          title: 'Old title',
          poster,
        },
      });
      const updated = buildGigCandidate({
        status: GigCandidateStatus.Reviewing,
        version: 1,
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          title: 'New title',
          poster,
        },
      });
      gigCandidateRepositoryMock.findById.mockResolvedValue(reviewing);
      gigCandidateRepositoryMock.updateGigCandidateGigDraft.mockResolvedValue(
        updated,
      );

      await expect(
        service.updateAdminGigCandidateGigDraft({
          gigCandidateId: reviewing.id,
          expectedVersion: 0,
          gigDraft: {
            communityIds: ['507f1f77bcf86cd799439011'],
            title: 'New title',
          },
        }),
      ).resolves.toEqual(updated);
      expect(
        gigCandidateRepositoryMock.updateGigCandidateGigDraft,
      ).toHaveBeenCalledWith({
        gigCandidateId: reviewing.id,
        expectedVersion: 0,
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          title: 'New title',
          poster,
        },
      });
      expect(gigPosterServiceMock.upload).not.toHaveBeenCalled();
    });

    it('should replace moderation media and store its new fileId', async () => {
      const poster = { bucketPath: 'gigCandidate/poster.jpg' };
      const posterFile = { buffer: Buffer.from('new poster') };
      const moderationPost: GigCandidate['posts'][number] = {
        to: Messenger.Telegram,
        type: PostType.Moderation,
        date: 1_700_000_001_000,
        id: 50,
        chatId: -200,
        fileId: 'old-file-id',
      };
      const reviewing = buildGigCandidate({
        status: GigCandidateStatus.Reviewing,
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          title: 'Old title',
          poster,
        },
        posts: [moderationPost],
      });
      const updated = buildGigCandidate({
        status: GigCandidateStatus.Reviewing,
        version: 1,
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          title: 'New title',
          poster,
        },
        posts: [moderationPost],
      });
      const persisted = buildGigCandidate({
        status: GigCandidateStatus.Reviewing,
        version: 1,
        gigDraft: updated.gigDraft,
        posts: [{ ...moderationPost, fileId: 'new-file-id' }],
      });
      gigPosterServiceMock.upload.mockResolvedValue({
        storedPoster: poster,
        posterFile: { ...posterFile, filename: 'poster.jpg' },
      });
      gigCandidateRepositoryMock.findById.mockResolvedValue(reviewing);
      gigCandidateRepositoryMock.updateGigCandidateGigDraft.mockResolvedValue(
        updated,
      );
      telegramServiceMock.editGigCandidatePost.mockResolvedValue({
        kind: PostEditKind.Media,
        message: {
          message_id: moderationPost.id,
          date: 1_700_000_002,
          chat: { id: moderationPost.chatId, type: 'channel' },
        },
        fileId: 'new-file-id',
      });
      gigCandidateRepositoryMock.updateGigCandidateModerationPostFileId.mockResolvedValue(
        persisted,
      );

      await expect(
        service.updateAdminGigCandidateGigDraft({
          gigCandidateId: reviewing.id,
          expectedVersion: 0,
          gigDraft: {
            communityIds: ['507f1f77bcf86cd799439011'],
            title: 'New title',
          },
          posterFile,
        }),
      ).resolves.toEqual(persisted);
      expect(telegramServiceMock.editGigCandidatePost).toHaveBeenCalledWith({
        gigCandidate: updated,
        post: moderationPost,
        isMediaUpdateRequired: true,
        posterFile: {
          buffer: posterFile.buffer,
          filename: 'poster.jpg',
        },
      });
      expect(
        gigCandidateRepositoryMock.updateGigCandidateModerationPostFileId,
      ).toHaveBeenCalledWith({
        gigCandidateId: reviewing.id,
        expectedVersion: 1,
        messageId: 50,
        chatId: -200,
        fileId: 'new-file-id',
      });
    });
  });

  describe('lookupGigDetails', () => {
    it('should return AI lookup data without writing GigCandidate state', async () => {
      const lookupResult = {
        title: 'Band',
        date: '2026-09-20',
        ticketsUrl: 'https://tickets.example/gig',
        locationHint: {
          locality: 'Barcelona',
          country: 'ES',
          venue: 'Venue',
        },
      };
      aiServiceMock.lookupGig.mockResolvedValue(lookupResult);

      await expect(
        service.lookupGigDetails({
          title: 'Band',
          location: 'Barcelona, ES',
        }),
      ).resolves.toEqual({
        gigDraft: {
          title: 'Band',
          date: '2026-09-20',
          ticketsUrl: 'https://tickets.example/gig',
        },
        locationHint: {
          locality: 'Barcelona',
          country: 'ES',
          venue: 'Venue',
        },
        locationMatch: null,
      });
      expect(aiServiceMock.lookupGig).toHaveBeenCalledWith({
        name: 'Band',
        location: 'Barcelona, ES',
      });
      expect(
        gigCandidateRepositoryMock.createGigCandidate,
      ).not.toHaveBeenCalled();
      expect(
        gigCandidateRepositoryMock.updateGigCandidateGigDraft,
      ).not.toHaveBeenCalled();
    });

    it.each([false, true])(
      'should return the unique catalog location when a Venue match exists: %s',
      async (hasVenueMatch) => {
        const locality = {
          id: '507f1f77bcf86cd799439011',
          countryIso: 'ES',
          name: 'Barcelona',
          aliases: ['BCN'],
          timeZone: 'Europe/Madrid',
        };
        const venue = {
          id: '507f1f77bcf86cd799439012',
          localityId: locality.id,
          name: 'Razzmatazz',
          aliases: ['Sala Razzmatazz'],
          isActive: true,
        };
        aiServiceMock.lookupGig.mockResolvedValueOnce({
          title: 'Band',
          date: '2026-09-20',
          ticketsUrl: '',
          locationHint: {
            locality: 'BCN',
            country: 'es',
            venue: 'Sala Razzmatazz',
          },
        });
        localityServiceMock.findUniqueLocalityByName.mockResolvedValueOnce(
          locality,
        );
        venueServiceMock.findUniqueActiveVenueByName.mockResolvedValueOnce(
          hasVenueMatch ? venue : null,
        );

        const lookup = await service.lookupGigDetails({
          title: 'Band',
          location: 'Barcelona',
        });

        const expectedMatch: GigCandidateLookupLocationMatch = {
          countryIso: 'ES',
          localityId: locality.id,
        };
        if (hasVenueMatch) expectedMatch.venueId = venue.id;
        expect(lookup?.locationMatch).toEqual(expectedMatch);
        expect(
          localityServiceMock.findUniqueLocalityByName,
        ).toHaveBeenCalledWith({
          countryIso: 'es',
          name: 'BCN',
        });
        expect(
          venueServiceMock.findUniqueActiveVenueByName,
        ).toHaveBeenCalledWith({
          localityId: locality.id,
          name: 'Sala Razzmatazz',
        });
      },
    );

    it('should skip catalog matching when AI finds no gig', async () => {
      aiServiceMock.lookupGig.mockResolvedValueOnce(null);

      await expect(
        service.lookupGigDetails({ title: 'Band', location: 'Barcelona' }),
      ).resolves.toBeNull();
      expect(
        localityServiceMock.findUniqueLocalityByName,
      ).not.toHaveBeenCalled();
      expect(
        venueServiceMock.findUniqueActiveVenueByName,
      ).not.toHaveBeenCalled();
    });
  });

  describe('sendGigCandidateToModeration', () => {
    it('should keep New status when no moderation poster can be prepared', async () => {
      service = await createService(
        new ConfigService({
          SHOULD_SEND_GIG_SUBMISSION_FEEDBACK_TO_ADMINS: '',
          DEFAULT_GIG_POSTER_URL: '',
        }),
      );
      const newGigCandidate = buildGigCandidate({
        gigDraft: { communityIds: ['507f1f77bcf86cd799439011'], title: 'Band' },
        version: 1,
      });
      gigCandidateRepositoryMock.findById.mockResolvedValue(newGigCandidate);

      await expect(
        service.sendGigCandidateToModeration({
          gigCandidateId: newGigCandidate.id,
          expectedVersion: 1,
        }),
      ).rejects.toThrow(
        `Cannot prepare GigCandidate ${newGigCandidate.id} for moderation without a poster.`,
      );
      expect(
        gigCandidateRepositoryMock.sendGigCandidateToModeration,
      ).not.toHaveBeenCalled();
      expect(
        telegramServiceMock.sendGigCandidateModerationPost,
      ).not.toHaveBeenCalled();
    });

    it('should use a messenger source image before the default poster', async () => {
      const intakePost: GigCandidate['posts'][number] = {
        to: Messenger.Telegram,
        type: PostType.Intake,
        date: 1_700_000_000_000,
        id: 40,
        chatId: -100,
        fileId: 'intake-source-image-file-id',
      };
      const newGigCandidate = buildGigCandidate({
        source: {
          type: GigSourceType.User,
          origin: {
            type: GigSourceUserOriginType.Messenger,
            messenger: Messenger.Telegram,
            message: { chatId: -100123, messageId: 42 },
          },
          image: {
            bucketPath: '/suggestions/image-id',
            telegramFileId: 'source-image-file-id',
          },
        },
        gigDraft: { communityIds: ['507f1f77bcf86cd799439011'], title: 'Band' },
        version: 1,
        posts: [intakePost],
      });
      const reviewing = buildGigCandidate({
        ...newGigCandidate,
        status: GigCandidateStatus.Reviewing,
        version: 2,
      });
      gigCandidateRepositoryMock.findById.mockResolvedValue(newGigCandidate);
      gigCandidateRepositoryMock.sendGigCandidateToModeration.mockResolvedValue(
        reviewing,
      );
      telegramServiceMock.sendGigCandidateModerationPost.mockResolvedValue(
        undefined,
      );

      await expect(
        service.sendGigCandidateToModeration({
          gigCandidateId: newGigCandidate.id,
          expectedVersion: 1,
        }),
      ).resolves.toEqual(reviewing);

      expect(gigPosterServiceMock.upload).not.toHaveBeenCalled();
      expect(
        gigCandidateRepositoryMock.sendGigCandidateToModeration,
      ).toHaveBeenCalledWith({
        gigCandidateId: newGigCandidate.id,
        expectedVersion: 1,
      });
      expect(
        telegramServiceMock.sendGigCandidateModerationPost,
      ).toHaveBeenCalledWith({
        gigCandidate: reviewing,
        location: undefined,
        posterFile: undefined,
      });
    });

    it('should commit moderation once and not retry failed feedback', async () => {
      const loggerWarnSpy = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const intakePost: GigCandidate['posts'][number] = {
        to: Messenger.Telegram,
        type: PostType.Intake,
        date: 1_700_000_000_000,
        id: 40,
        chatId: -100,
      };
      const newGigCandidate = buildGigCandidate({
        gigDraft: { communityIds: ['507f1f77bcf86cd799439011'], title: 'Band' },
        version: 1,
        posts: [intakePost],
      });
      const reviewing = buildGigCandidate({
        ...newGigCandidate,
        gigDraft: {
          ...newGigCandidate.gigDraft,
          poster: { bucketPath: 'gigs/default.jpg' },
        },
        status: GigCandidateStatus.Reviewing,
        version: 2,
      });
      const moderationPost: GigCandidate['posts'][number] = {
        to: Messenger.Telegram,
        type: PostType.Moderation,
        date: 1_700_000_001_000,
        id: 50,
        chatId: -200,
        fileId: 'moderation-file-id',
      };
      const stored = buildGigCandidate({
        ...reviewing,
        version: 3,
        posts: [intakePost, moderationPost],
      });
      gigCandidateRepositoryMock.findById.mockResolvedValue(newGigCandidate);
      gigPosterServiceMock.upload.mockResolvedValue({
        storedPoster: reviewing.gigDraft.poster!,
        posterFile: {
          buffer: Buffer.from('default poster'),
          filename: 'poster.jpg',
          mimetype: 'image/jpeg',
        },
      });
      gigCandidateRepositoryMock.sendGigCandidateToModeration.mockResolvedValue(
        reviewing,
      );
      telegramServiceMock.sendGigCandidateModerationPost.mockResolvedValue({
        messageId: moderationPost.id,
        chatId: moderationPost.chatId,
        sentAtSeconds: 1_700_000_001,
        fileId: moderationPost.fileId,
      });
      gigCandidateRepositoryMock.appendGigCandidatePostIfAbsent.mockResolvedValue(
        stored,
      );
      telegramServiceMock.updateGigCandidateIntakePostAfterModeration.mockResolvedValue(
        undefined,
      );
      telegramServiceMock.sendGigCandidateFeedback.mockRejectedValueOnce(
        new Error('Telegram unavailable'),
      );

      await expect(
        service.sendGigCandidateToModeration({
          gigCandidateId: newGigCandidate.id,
          expectedVersion: 1,
        }),
      ).resolves.toEqual(stored);
      expect(
        gigCandidateRepositoryMock.sendGigCandidateToModeration,
      ).toHaveBeenCalledWith({
        gigCandidateId: newGigCandidate.id,
        expectedVersion: 1,
        poster: reviewing.gigDraft.poster,
      });
      expect(
        telegramServiceMock.sendGigCandidateModerationPost,
      ).toHaveBeenCalledWith({
        gigCandidate: reviewing,
        location: undefined,
        posterFile: {
          buffer: Buffer.from('default poster'),
          filename: 'poster.jpg',
          contentType: 'image/jpeg',
        },
      });
      expect(
        gigCandidateRepositoryMock.appendGigCandidatePostIfAbsent,
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          gigCandidateId: newGigCandidate.id,
          expectedVersion: 2,
          post: expect.objectContaining({ type: PostType.Moderation }),
        }),
      );
      expect(
        telegramServiceMock.updateGigCandidateIntakePostAfterModeration,
      ).toHaveBeenCalledWith({
        gigCandidate: stored,
        intakePost,
        moderationPost,
      });
      expect(telegramServiceMock.sendGigCandidateFeedback).toHaveBeenCalledWith(
        {
          kind: 'acceptedForModeration',
          subject: { type: 'gigTitle', title: 'Band' },
          chatId: '42',
        },
      );
      expect(
        telegramServiceMock.sendGigCandidateFeedback,
      ).toHaveBeenCalledTimes(1);
      expect(loggerWarnSpy).toHaveBeenCalledWith(
        `sendGigCandidateFeedback failed for gigCandidateId=${stored.id}: Telegram unavailable`,
      );
    });

    it('should preserve Intake actions for retry when sending Moderation fails', async () => {
      const intakePost: GigCandidate['posts'][number] = {
        to: Messenger.Telegram,
        type: PostType.Intake,
        date: 1_700_000_000_000,
        id: 40,
        chatId: -100,
      };
      const newGigCandidate = buildGigCandidate({
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          poster: { bucketPath: 'gigs/poster.jpg' },
        },
        version: 1,
        posts: [intakePost],
      });
      const reviewing = buildGigCandidate({
        gigDraft: newGigCandidate.gigDraft,
        status: GigCandidateStatus.Reviewing,
        version: 2,
        posts: [intakePost],
      });
      gigCandidateRepositoryMock.findById.mockResolvedValue(newGigCandidate);
      gigCandidateRepositoryMock.sendGigCandidateToModeration.mockResolvedValue(
        reviewing,
      );
      telegramServiceMock.sendGigCandidateModerationPost.mockRejectedValue(
        new Error('Telegram unavailable'),
      );

      await expect(
        service.sendGigCandidateToModeration({
          gigCandidateId: newGigCandidate.id,
          expectedVersion: 1,
        }),
      ).resolves.toEqual(reviewing);
      expect(
        telegramServiceMock.updateGigCandidateIntakePostAfterModeration,
      ).not.toHaveBeenCalled();
    });

    it('should not transition a Reviewing GigCandidate twice on repeated callback', async () => {
      const reviewing = buildGigCandidate({
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          poster: { bucketPath: 'gigs/poster.jpg' },
        },
        status: GigCandidateStatus.Reviewing,
        version: 2,
      });
      gigCandidateRepositoryMock.findById.mockResolvedValue(reviewing);
      telegramServiceMock.sendGigCandidateModerationPost.mockResolvedValue(
        undefined,
      );

      await expect(
        service.sendGigCandidateToModeration({
          gigCandidateId: reviewing.id,
          expectedVersion: 0,
        }),
      ).resolves.toEqual(reviewing);
      expect(
        gigCandidateRepositoryMock.sendGigCandidateToModeration,
      ).not.toHaveBeenCalled();
      expect(
        telegramServiceMock.sendGigCandidateFeedback,
      ).not.toHaveBeenCalled();
    });

    it('should not duplicate an existing Moderation post', async () => {
      const moderationPost: GigCandidate['posts'][number] = {
        to: Messenger.Telegram,
        type: PostType.Moderation,
        fileId: 'moderation-file-id',
        date: 1_700_000_001_000,
        id: 50,
        chatId: -200,
      };
      const reviewing = buildGigCandidate({
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          poster: { bucketPath: 'gigs/poster.jpg' },
        },
        status: GigCandidateStatus.Reviewing,
        version: 3,
        posts: [moderationPost],
      });
      gigCandidateRepositoryMock.findById.mockResolvedValue(reviewing);

      await expect(
        service.sendGigCandidateToModeration({
          gigCandidateId: reviewing.id,
          expectedVersion: 1,
        }),
      ).resolves.toEqual(reviewing);
      expect(
        telegramServiceMock.sendGigCandidateModerationPost,
      ).not.toHaveBeenCalled();
      expect(
        gigCandidateRepositoryMock.appendGigCandidatePostIfAbsent,
      ).not.toHaveBeenCalled();
    });

    it('should retry only the Intake handoff update after its first failure', async () => {
      const intakePost: GigCandidate['posts'][number] = {
        to: Messenger.Telegram,
        type: PostType.Intake,
        date: 1_700_000_000_000,
        id: 40,
        chatId: -100,
      };
      const moderationPost: GigCandidate['posts'][number] = {
        to: Messenger.Telegram,
        type: PostType.Moderation,
        fileId: 'moderation-file-id',
        date: 1_700_000_001_000,
        id: 50,
        chatId: -200,
      };
      const reviewing = buildGigCandidate({
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          poster: { bucketPath: 'gigs/poster.jpg' },
        },
        status: GigCandidateStatus.Reviewing,
        version: 3,
        posts: [intakePost, moderationPost],
      });
      gigCandidateRepositoryMock.findById.mockResolvedValue(reviewing);
      telegramServiceMock.updateGigCandidateIntakePostAfterModeration
        .mockRejectedValueOnce(new Error('Telegram update failed'))
        .mockResolvedValueOnce(undefined);

      await expect(
        service.sendGigCandidateToModeration({
          gigCandidateId: reviewing.id,
          expectedVersion: 1,
        }),
      ).resolves.toEqual(reviewing);
      await expect(
        service.sendGigCandidateToModeration({
          gigCandidateId: reviewing.id,
          expectedVersion: 1,
        }),
      ).resolves.toEqual(reviewing);

      expect(
        telegramServiceMock.updateGigCandidateIntakePostAfterModeration,
      ).toHaveBeenCalledTimes(2);
      expect(
        telegramServiceMock.sendGigCandidateModerationPost,
      ).not.toHaveBeenCalled();
    });
  });

  describe('approveGigCandidate', () => {
    it('should approve and create one complete visible Gig in the transaction', async () => {
      const moderationPost: GigCandidate['posts'][number] = {
        to: Messenger.Telegram,
        type: PostType.Moderation,
        fileId: 'moderation-file-id',
        date: 1_700_000_001_000,
        id: 50,
        chatId: -200,
      };
      const reviewing = buildGigCandidate({
        status: GigCandidateStatus.Reviewing,
        source: {
          type: GigSourceType.User,
          origin: {
            type: GigSourceUserOriginType.Messenger,
            messenger: Messenger.Telegram,
            message: { chatId: -100123, messageId: 42 },
          },
          originalText: 'Private intake text',
        },
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          venueIds: ['507f1f77bcf86cd799439012'],
          title: 'Radiohead',
          date: Date.UTC(2026, 5, 12),
          ticketsUrl: 'https://tickets.example/radiohead',
          poster: { bucketPath: 'posters/radiohead.jpg' },
        },
        posts: [moderationPost],
      });
      const approved = buildGigCandidate({
        ...reviewing,
        status: GigCandidateStatus.Approved,
        version: 1,
        posts: [],
        gigId: '507f1f77bcf86cd799439011',
        approvedAt: new Date('2026-09-01T12:00:00.000Z'),
        approvedByUserId: '507f1f77bcf86cd799439077',
      });
      const gig = buildGigApprovalResult();
      approvalTransactionMock.findGigCandidateById.mockResolvedValue(reviewing);
      approvalTransactionMock.createGigId.mockReturnValue(gig.id);
      approvalTransactionMock.isGigPublicIdTaken.mockResolvedValue(false);
      approvalTransactionMock.approveGigCandidate.mockResolvedValue(approved);
      approvalTransactionMock.createGig.mockResolvedValue(gig);
      gigCalendarServiceMock.toCalendarEvent.mockReturnValue({ event: true });
      venueServiceMock.getActiveVenueSelection.mockResolvedValue({
        locality: {
          id: '507f1f77bcf86cd799439013',
          countryIso: 'ES',
          name: 'Barcelona',
          aliases: [],
          timeZone: 'Europe/Madrid',
        },
        venues: [
          {
            id: '507f1f77bcf86cd799439012',
            localityId: '507f1f77bcf86cd799439013',
            name: 'Palau Sant Jordi',
            aliases: [],
            isActive: true,
          },
        ],
      });

      await expect(
        approvalService.approveGigCandidate({
          gigCandidateId: reviewing.id,
          expectedVersion: 0,
          approvedByUserId: approved.approvedByUserId!,
        }),
      ).resolves.toEqual(gig);

      expect(venueServiceMock.getActiveVenueSelection).toHaveBeenCalledWith([
        '507f1f77bcf86cd799439012',
      ]);

      expect(approvalTransactionMock.approveGigCandidate).toHaveBeenCalledWith(
        expect.objectContaining({
          gigCandidateId: reviewing.id,
          expectedVersion: 0,
          gigId: gig.id,
          approvedByUserId: approved.approvedByUserId,
          approvedAt: expect.any(Date),
          moderationPost,
        }),
      );
      expect(approvalTransactionMock.createGig).toHaveBeenCalledWith({
        gigId: gig.id,
        communityIds: ['507f1f77bcf86cd799439011'],
        venueIds: ['507f1f77bcf86cd799439012'],
        publicId: gig.publicId,
        title: 'Radiohead',
        date: Date.UTC(2026, 5, 12),
        ticketsUrl: 'https://tickets.example/radiohead',
        poster: { bucketPath: 'posters/radiohead.jpg' },
        source: {
          type: GigSourceType.User,
          origin: {
            type: GigSourceUserOriginType.Messenger,
            messenger: Messenger.Telegram,
          },
        },
        moderationPost,
      });
      expect(gigServiceMock.generateUniquePublicId).toHaveBeenCalledWith({
        title: 'Radiohead',
        yyyyMmDd: '2026-06-12',
        isPublicIdTaken: expect.any(Function),
      });
      expect(approvalTransactionMock.isGigPublicIdTaken).toHaveBeenCalledWith(
        'radiohead-2026-06-12',
      );
      expect(
        gigFeedRevalidationServiceMock.revalidateGigFeedsOrThrow,
      ).toHaveBeenCalledWith({
        communityIds: gig.communityIds,
      });
      expect(calendarServiceMock.addEvent).toHaveBeenCalledWith({
        event: true,
      });
      expect(telegramServiceMock.updateGigModerationPost).toHaveBeenCalledWith({
        gigId: gig.id,
        expectedVersion: gig.version,
        isVisible: gig.isVisible,
        title: gig.title,
        publicId: gig.publicId,
        moderationPost: { chatId: -200, messageId: 50 },
      });
      expect(
        telegramServiceMock.sendGigCandidateFeedback,
      ).not.toHaveBeenCalled();
    });

    it('should stop before writing when multiple Moderation posts are present', async () => {
      const reviewing = buildGigCandidate({
        status: GigCandidateStatus.Reviewing,
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          venueIds: ['507f1f77bcf86cd799439012'],
          title: 'Radiohead',
          date: Date.UTC(2026, 5, 12),
          ticketsUrl: 'https://tickets.example/radiohead',
          poster: { bucketPath: 'posters/radiohead.jpg' },
        },
        posts: [
          {
            to: Messenger.Telegram,
            type: PostType.Moderation,
            fileId: 'moderation-file-id-1',
            date: 1_700_000_001_000,
            id: 50,
            chatId: -200,
          },
          {
            to: Messenger.Telegram,
            type: PostType.Moderation,
            fileId: 'moderation-file-id-2',
            date: 1_700_000_002_000,
            id: 51,
            chatId: -200,
          },
        ],
      });
      approvalTransactionMock.findGigCandidateById.mockResolvedValue(reviewing);

      await expect(
        approvalService.approveGigCandidate({
          gigCandidateId: reviewing.id,
          expectedVersion: reviewing.version,
          approvedByUserId: '507f1f77bcf86cd799439077',
        }),
      ).rejects.toThrow(
        `GigCandidate ${reviewing.id} has multiple Telegram Moderation posts.`,
      );
      expect(
        approvalTransactionMock.approveGigCandidate,
      ).not.toHaveBeenCalled();
      expect(approvalTransactionMock.createGig).not.toHaveBeenCalled();
    });

    it('should abort before Gig allocation when expected version is stale', async () => {
      const reviewing = buildGigCandidate({
        status: GigCandidateStatus.Reviewing,
        version: 2,
      });
      approvalTransactionMock.findGigCandidateById.mockResolvedValue(reviewing);

      await expect(
        approvalService.approveGigCandidate({
          gigCandidateId: reviewing.id,
          expectedVersion: 1,
          approvedByUserId: '507f1f77bcf86cd799439077',
        }),
      ).rejects.toMatchObject({
        name: GigCandidateConflictError.name,
        reason: 'versionConflict',
      });
      expect(approvalTransactionMock.createGigId).not.toHaveBeenCalled();
      expect(approvalTransactionMock.createGig).not.toHaveBeenCalled();
    });

    it('should leave Reviewing unchanged when gigDraft validation fails', async () => {
      const reviewing = buildGigCandidate({
        status: GigCandidateStatus.Reviewing,
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          title: 'Incomplete',
        },
      });
      approvalTransactionMock.findGigCandidateById.mockResolvedValue(reviewing);

      await expect(
        approvalService.approveGigCandidate({
          gigCandidateId: reviewing.id,
          expectedVersion: 0,
          approvedByUserId: '507f1f77bcf86cd799439077',
        }),
      ).rejects.toBeInstanceOf(GigCandidateApprovalValidationError);
      expect(
        approvalTransactionMock.approveGigCandidate,
      ).not.toHaveBeenCalled();
      expect(approvalTransactionMock.createGig).not.toHaveBeenCalled();
    });

    it('should leave Reviewing unchanged when Venue assignment validation fails', async () => {
      const reviewing = buildGigCandidate({
        status: GigCandidateStatus.Reviewing,
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          venueIds: ['507f1f77bcf86cd799439012'],
          title: 'Radiohead',
          date: Date.UTC(2026, 5, 12),
          ticketsUrl: 'https://tickets.example/radiohead',
          poster: { bucketPath: 'posters/radiohead.jpg' },
        },
      });
      approvalTransactionMock.findGigCandidateById.mockResolvedValue(reviewing);
      venueServiceMock.getActiveVenueSelection.mockRejectedValueOnce(
        new BadRequestException(
          'All assigned Venues must belong to the same Locality',
        ),
      );

      await expect(
        approvalService.approveGigCandidate({
          gigCandidateId: reviewing.id,
          expectedVersion: 0,
          approvedByUserId: '507f1f77bcf86cd799439077',
        }),
      ).rejects.toThrow('All assigned Venues must belong to the same Locality');
      expect(
        approvalTransactionMock.approveGigCandidate,
      ).not.toHaveBeenCalled();
      expect(approvalTransactionMock.createGig).not.toHaveBeenCalled();
    });

    it('should return the existing Gig for an already Approved GigCandidate', async () => {
      const gig = buildGigApprovalResult();
      const approved = buildGigCandidate({
        status: GigCandidateStatus.Approved,
        version: 1,
        gigId: gig.id,
        approvedAt: new Date('2026-09-01T12:00:00.000Z'),
        approvedByUserId: '507f1f77bcf86cd799439077',
      });
      approvalTransactionMock.findGigCandidateById.mockResolvedValue(approved);
      approvalTransactionMock.findGigById.mockResolvedValue(gig);

      await expect(
        approvalService.approveGigCandidate({
          gigCandidateId: approved.id,
          expectedVersion: 0,
          approvedByUserId: '507f1f77bcf86cd799439077',
        }),
      ).resolves.toEqual(gig);
      expect(
        approvalTransactionMock.approveGigCandidate,
      ).not.toHaveBeenCalled();
      expect(approvalTransactionMock.createGig).not.toHaveBeenCalled();
      expect(
        gigFeedRevalidationServiceMock.revalidateGigFeedsOrThrow,
      ).not.toHaveBeenCalled();
      expect(
        telegramServiceMock.sendGigCandidateFeedback,
      ).not.toHaveBeenCalled();
    });

    it('should skip submitter feedback for a provider-origin GigCandidate', async () => {
      const source: GigCandidate['source'] = {
        type: GigSourceType.Provider,
        provider: {
          name: 'exampleProvider',
          externalEventId: 'event-1',
          sourceUrl: 'https://provider.example/events/1',
          fetchedAt: new Date(),
        },
      };
      const reviewing = buildGigCandidate({
        status: GigCandidateStatus.Reviewing,
        source,
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          venueIds: ['507f1f77bcf86cd799439012'],
          title: 'Radiohead',
          date: Date.UTC(2026, 5, 12),
          ticketsUrl: 'https://tickets.example/radiohead',
          poster: { bucketPath: 'posters/radiohead.jpg' },
        },
      });
      const gig = buildGigApprovalResult({ source });
      const approved = buildGigCandidate({
        ...reviewing,
        status: GigCandidateStatus.Approved,
        version: 1,
        gigId: gig.id,
        approvedAt: new Date(),
        approvedByUserId: '507f1f77bcf86cd799439077',
      });
      approvalTransactionMock.findGigCandidateById.mockResolvedValue(reviewing);
      approvalTransactionMock.createGigId.mockReturnValue(gig.id);
      approvalTransactionMock.isGigPublicIdTaken.mockResolvedValue(false);
      approvalTransactionMock.approveGigCandidate.mockResolvedValue(approved);
      approvalTransactionMock.createGig.mockResolvedValue(gig);

      await expect(
        approvalService.approveGigCandidate({
          gigCandidateId: reviewing.id,
          expectedVersion: 0,
          approvedByUserId: approved.approvedByUserId!,
        }),
      ).resolves.toEqual(gig);
      expect(userServiceMock.findActiveUserById).not.toHaveBeenCalled();
      expect(
        telegramServiceMock.sendGigCandidateFeedback,
      ).not.toHaveBeenCalled();
    });

    it('should not create a Gig when the conditional approval loses a race', async () => {
      const reviewing = buildGigCandidate({
        status: GigCandidateStatus.Reviewing,
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          venueIds: ['507f1f77bcf86cd799439012'],
          title: 'Radiohead',
          date: Date.UTC(2026, 5, 12),
          ticketsUrl: 'https://tickets.example/radiohead',
          poster: { bucketPath: 'posters/radiohead.jpg' },
        },
      });
      approvalTransactionMock.findGigCandidateById.mockResolvedValue(reviewing);
      approvalTransactionMock.createGigId.mockReturnValue(
        '507f1f77bcf86cd799439011',
      );
      approvalTransactionMock.isGigPublicIdTaken.mockResolvedValue(false);
      approvalTransactionMock.approveGigCandidate.mockResolvedValue(null);

      await expect(
        approvalService.approveGigCandidate({
          gigCandidateId: reviewing.id,
          expectedVersion: 0,
          approvedByUserId: '507f1f77bcf86cd799439077',
        }),
      ).rejects.toMatchObject({
        name: GigCandidateConflictError.name,
        reason: 'concurrentModification',
      });
      expect(approvalTransactionMock.createGig).not.toHaveBeenCalled();
    });

    it('should preserve approved state when every post-commit integration fails', async () => {
      const reviewing = buildGigCandidate({
        status: GigCandidateStatus.Reviewing,
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          venueIds: ['507f1f77bcf86cd799439012'],
          title: 'Radiohead',
          date: Date.UTC(2026, 5, 12),
          ticketsUrl: 'https://tickets.example/radiohead',
          poster: { bucketPath: 'posters/radiohead.jpg' },
        },
        posts: [
          {
            to: Messenger.Telegram,
            type: PostType.Moderation,
            fileId: 'moderation-file-id',
            date: 1_700_000_001_000,
            id: 50,
            chatId: -200,
          },
        ],
      });
      const gig = buildGigApprovalResult();
      const approved = buildGigCandidate({
        ...reviewing,
        status: GigCandidateStatus.Approved,
        version: 1,
        gigId: gig.id,
        approvedAt: new Date(),
        approvedByUserId: '507f1f77bcf86cd799439077',
      });
      approvalTransactionMock.findGigCandidateById.mockResolvedValue(reviewing);
      approvalTransactionMock.createGigId.mockReturnValue(gig.id);
      approvalTransactionMock.isGigPublicIdTaken.mockResolvedValue(false);
      approvalTransactionMock.approveGigCandidate.mockResolvedValue(approved);
      approvalTransactionMock.createGig.mockResolvedValue(gig);
      gigCalendarServiceMock.toCalendarEvent.mockReturnValue({ event: true });
      gigFeedRevalidationServiceMock.revalidateGigFeedsOrThrow.mockRejectedValue(
        new Error('Revalidation unavailable'),
      );
      calendarServiceMock.addEvent.mockRejectedValue(
        new Error('Calendar unavailable'),
      );
      telegramServiceMock.updateGigModerationPost.mockRejectedValue(
        new Error('Telegram unavailable'),
      );
      telegramServiceMock.sendGigCandidateFeedback.mockRejectedValueOnce(
        new Error('Telegram feedback unavailable'),
      );

      await expect(
        approvalService.approveGigCandidate({
          gigCandidateId: reviewing.id,
          expectedVersion: 0,
          approvedByUserId: '507f1f77bcf86cd799439077',
        }),
      ).resolves.toEqual(gig);
      expect(calendarServiceMock.addEvent).toHaveBeenCalledOnce();
      expect(
        telegramServiceMock.updateGigModerationPost,
      ).toHaveBeenCalledOnce();
      expect(
        telegramServiceMock.sendGigCandidateFeedback,
      ).toHaveBeenCalledOnce();
    });
  });

  describe('rejectGigCandidate', () => {
    it('should conditionally reject New GigCandidate with audit fields', async () => {
      const intakePost: GigCandidate['posts'][number] = {
        to: Messenger.Telegram,
        type: PostType.Intake,
        date: 1_700_000_000_000,
        id: 40,
        chatId: -100,
      };
      const newGigCandidate = buildGigCandidate({
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          title: 'Rejected gig',
        },
        posts: [intakePost],
      });
      const rejectedByUserId = '507f1f77bcf86cd799439077';
      const rejected = buildGigCandidate({
        status: GigCandidateStatus.Rejected,
        version: 1,
        rejectedAt: new Date('2026-08-24T12:00:00.000Z'),
        rejectedByUserId,
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          title: 'Rejected gig',
        },
        posts: [intakePost],
      });
      gigCandidateRepositoryMock.findById.mockResolvedValue(newGigCandidate);
      gigCandidateRepositoryMock.rejectGigCandidate.mockResolvedValue(rejected);
      telegramServiceMock.updateRejectedGigCandidatePost.mockResolvedValue(
        undefined,
      );

      await expect(
        service.rejectGigCandidate({
          gigCandidateId: newGigCandidate.id,
          expectedVersion: 0,
          rejectedByUserId,
        }),
      ).resolves.toEqual(rejected);
      expect(
        gigCandidateRepositoryMock.rejectGigCandidate,
      ).toHaveBeenCalledWith({
        gigCandidateId: newGigCandidate.id,
        expectedVersion: 0,
        rejectedByUserId: rejected.rejectedByUserId,
        rejectedAt: expect.any(Date),
      });
      expect(telegramServiceMock.sendGigCandidateFeedback).toHaveBeenCalledWith(
        {
          kind: 'rejected',
          subject: { type: 'gigTitle', title: 'Rejected gig' },
          chatId: '42',
        },
      );
      expect(
        telegramServiceMock.updateRejectedGigCandidatePost,
      ).toHaveBeenCalledWith({ gigCandidate: rejected, post: intakePost });
    });

    it('should use the source message for known chat user feedback when the title is missing', async () => {
      const intakePost: GigCandidate['posts'][number] = {
        to: Messenger.Telegram,
        type: PostType.Intake,
        date: 1_700_000_000_000,
        id: 40,
        chatId: -100,
      };
      const source: GigCandidate['source'] = {
        type: GigSourceType.User,
        userId: '507f1f77bcf86cd799439088',
        origin: {
          type: GigSourceUserOriginType.Messenger,
          messenger: Messenger.Telegram,
          message: { chatId: -100123, messageId: 42 },
        },
        originalText: 'Radiohead in Barcelona',
      };
      const newGigCandidate = buildGigCandidate({
        source,
        posts: [intakePost],
      });
      const rejected = buildGigCandidate({
        source,
        status: GigCandidateStatus.Rejected,
        version: 1,
        rejectedAt: new Date('2026-08-24T12:00:00.000Z'),
        rejectedByUserId: '507f1f77bcf86cd799439077',
        posts: [intakePost],
      });
      gigCandidateRepositoryMock.findById.mockResolvedValue(newGigCandidate);
      gigCandidateRepositoryMock.rejectGigCandidate.mockResolvedValue(rejected);
      telegramServiceMock.updateRejectedGigCandidatePost.mockResolvedValue(
        undefined,
      );

      await service.rejectGigCandidate({
        gigCandidateId: newGigCandidate.id,
        expectedVersion: 0,
        rejectedByUserId: rejected.rejectedByUserId!,
      });

      expect(telegramServiceMock.sendGigCandidateFeedback).toHaveBeenCalledWith(
        {
          kind: 'rejected',
          subject: {
            type: 'chatMessage',
            chatId: -100123,
            messageId: 42,
          },
          chatId: '42',
        },
      );
      expect(userServiceMock.findActiveUserById).toHaveBeenCalledWith(
        source.userId,
      );
    });

    it('should skip rejected feedback when the chat user is unknown', async () => {
      const loggerWarnSpy = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const source: GigCandidate['source'] = {
        type: GigSourceType.User,
        origin: {
          type: GigSourceUserOriginType.Messenger,
          messenger: Messenger.Telegram,
          message: { chatId: -100123, messageId: 42 },
        },
        originalText: 'Radiohead in Barcelona',
      };
      const newGigCandidate = buildGigCandidate({ source });
      const rejected = buildGigCandidate({
        source,
        status: GigCandidateStatus.Rejected,
        version: 1,
        rejectedAt: new Date('2026-08-24T12:00:00.000Z'),
        rejectedByUserId: '507f1f77bcf86cd799439077',
      });
      gigCandidateRepositoryMock.findById.mockResolvedValue(newGigCandidate);
      gigCandidateRepositoryMock.rejectGigCandidate.mockResolvedValue(rejected);

      await service.rejectGigCandidate({
        gigCandidateId: newGigCandidate.id,
        expectedVersion: 0,
        rejectedByUserId: rejected.rejectedByUserId!,
      });

      expect(
        telegramServiceMock.sendGigCandidateFeedback,
      ).not.toHaveBeenCalled();
      expect(userServiceMock.findActiveUserById).not.toHaveBeenCalled();
      expect(loggerWarnSpy).not.toHaveBeenCalled();
    });

    it('should preserve rejected state and Intake reference when Telegram update fails', async () => {
      const intakePost: GigCandidate['posts'][number] = {
        to: Messenger.Telegram,
        type: PostType.Intake,
        date: 1_700_000_000_000,
        id: 40,
        chatId: -100,
      };
      const newGigCandidate = buildGigCandidate({ posts: [intakePost] });
      const rejected = buildGigCandidate({
        status: GigCandidateStatus.Rejected,
        version: 1,
        rejectedAt: new Date('2026-08-24T12:00:00.000Z'),
        rejectedByUserId: '507f1f77bcf86cd799439077',
        posts: [intakePost],
      });
      gigCandidateRepositoryMock.findById.mockResolvedValue(newGigCandidate);
      gigCandidateRepositoryMock.rejectGigCandidate.mockResolvedValue(rejected);
      telegramServiceMock.updateRejectedGigCandidatePost.mockRejectedValue(
        new Error('Telegram update failed'),
      );

      await expect(
        service.rejectGigCandidate({
          gigCandidateId: newGigCandidate.id,
          expectedVersion: 0,
          rejectedByUserId: rejected.rejectedByUserId!,
        }),
      ).resolves.toEqual(rejected);
      expect(
        telegramServiceMock.updateRejectedGigCandidatePost,
      ).toHaveBeenCalledWith({ gigCandidate: rejected, post: intakePost });
    });

    it('should preserve rejection and suppress the expected feedback warning when the Telegram chat is unavailable', async () => {
      const loggerWarnSpy = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const moderationPost: GigCandidate['posts'][number] = {
        to: Messenger.Telegram,
        type: PostType.Moderation,
        fileId: 'moderation-file-id',
        date: 1_700_000_001_000,
        id: 50,
        chatId: -200,
      };
      const intakePost: GigCandidate['posts'][number] = {
        to: Messenger.Telegram,
        type: PostType.Intake,
        date: 1_700_000_000_000,
        id: 40,
        chatId: -100,
      };
      const reviewing = buildGigCandidate({
        status: GigCandidateStatus.Reviewing,
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          title: 'Rejected gig',
        },
        posts: [intakePost, moderationPost],
      });
      const rejected = buildGigCandidate({
        status: GigCandidateStatus.Rejected,
        version: 1,
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          title: 'Rejected gig',
        },
        posts: [intakePost, moderationPost],
        rejectedAt: new Date(),
        rejectedByUserId: '507f1f77bcf86cd799439077',
      });
      gigCandidateRepositoryMock.findById.mockResolvedValue(reviewing);
      gigCandidateRepositoryMock.rejectGigCandidate.mockResolvedValue(rejected);
      telegramServiceMock.updateRejectedGigCandidatePost.mockRejectedValue(
        new Error('Telegram unavailable'),
      );
      telegramServiceMock.sendGigCandidateFeedback.mockRejectedValue({
        isAxiosError: true,
        message: 'Request failed with status code 400',
        response: {
          status: 400,
          data: {
            ok: false,
            error_code: 400,
            description: 'Bad Request: chat not found',
          },
        },
      });

      await expect(
        service.rejectGigCandidate({
          gigCandidateId: reviewing.id,
          expectedVersion: 0,
          rejectedByUserId: rejected.rejectedByUserId!,
        }),
      ).resolves.toEqual(rejected);
      expect(
        telegramServiceMock.updateRejectedGigCandidatePost,
      ).toHaveBeenCalledWith({ gigCandidate: rejected, post: moderationPost });
      expect(
        telegramServiceMock.sendGigCandidateFeedback,
      ).toHaveBeenCalledOnce();
      expect(loggerWarnSpy).not.toHaveBeenCalledWith(
        'sendGigCandidateFeedback failed for gigCandidateId=507f1f77bcf86cd799439099: Request failed with status code 400; httpStatus=400; telegramErrorCode=400; telegramDescription=Bad Request: chat not found',
      );
    });

    it('should return illegal-transition conflict for repeated rejection', async () => {
      const rejectedByUserId = '507f1f77bcf86cd799439077';
      const rejected = buildGigCandidate({
        status: GigCandidateStatus.Rejected,
        version: 1,
        rejectedAt: new Date('2026-08-24T12:00:00.000Z'),
        rejectedByUserId,
      });
      gigCandidateRepositoryMock.findById.mockResolvedValue(rejected);

      await expect(
        service.rejectGigCandidate({
          gigCandidateId: rejected.id,
          expectedVersion: 1,
          rejectedByUserId,
        }),
      ).rejects.toMatchObject({
        name: GigCandidateConflictError.name,
        command: GigCandidateCommand.Reject,
        reason: 'illegalTransition',
      });
      expect(
        gigCandidateRepositoryMock.rejectGigCandidate,
      ).not.toHaveBeenCalled();
    });
  });

  describe('updateGigCandidateGigDraft', () => {
    it('should conditionally update Reviewing gigDraft', async () => {
      const moderationPost: GigCandidate['posts'][number] = {
        to: Messenger.Telegram,
        type: PostType.Moderation,
        fileId: 'moderation-file-id',
        date: 1_700_000_001_000,
        id: 50,
        chatId: -200,
      };
      const reviewing = buildGigCandidate({
        status: GigCandidateStatus.Reviewing,
        posts: [moderationPost],
      });
      const updated = buildGigCandidate({
        status: GigCandidateStatus.Reviewing,
        version: 1,
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          title: 'Updated title',
        },
        posts: [moderationPost],
      });
      gigCandidateRepositoryMock.findById.mockResolvedValue(reviewing);
      gigCandidateRepositoryMock.updateGigCandidateGigDraft.mockResolvedValue(
        updated,
      );

      await expect(
        service.updateGigCandidateGigDraft({
          gigCandidateId: reviewing.id,
          expectedVersion: 0,
          gigDraft: {
            communityIds: ['507f1f77bcf86cd799439011'],
            title: 'Updated title',
          },
        }),
      ).resolves.toEqual(updated);
      expect(
        gigCandidateRepositoryMock.updateGigCandidateGigDraft,
      ).toHaveBeenCalledWith({
        gigCandidateId: reviewing.id,
        expectedVersion: 0,
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          title: 'Updated title',
        },
      });
      expect(telegramServiceMock.editGigCandidatePost).toHaveBeenCalledWith({
        gigCandidate: updated,
        post: moderationPost,
        isMediaUpdateRequired: false,
        posterFile: undefined,
      });
    });

    it('should not store a fileId when Telegram returns no photo after media edit', async () => {
      const moderationPost: GigCandidate['posts'][number] = {
        to: Messenger.Telegram,
        type: PostType.Moderation,
        date: 1_700_000_001_000,
        id: 50,
        chatId: -200,
        fileId: 'old-file-id',
      };
      const reviewing = buildGigCandidate({
        status: GigCandidateStatus.Reviewing,
        posts: [moderationPost],
      });
      const updated = buildGigCandidate({
        status: GigCandidateStatus.Reviewing,
        version: 1,
        posts: [moderationPost],
      });
      gigCandidateRepositoryMock.findById.mockResolvedValue(reviewing);
      gigCandidateRepositoryMock.updateGigCandidateGigDraft.mockResolvedValue(
        updated,
      );
      telegramServiceMock.editGigCandidatePost.mockResolvedValue({
        kind: PostEditKind.Media,
        message: {
          message_id: moderationPost.id,
          date: 1_700_000_002,
          chat: { id: moderationPost.chatId, type: 'channel' },
        },
      });
      vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

      await expect(
        service.updateGigCandidateGigDraft({
          gigCandidateId: reviewing.id,
          expectedVersion: 0,
          gigDraft: {
            communityIds: ['507f1f77bcf86cd799439011'],
            title: 'Updated title',
          },
          posterFile: {
            buffer: Buffer.from('updated poster'),
            filename: 'poster.jpg',
          },
        }),
      ).resolves.toEqual(updated);
      expect(
        gigCandidateRepositoryMock.updateGigCandidateModerationPostFileId,
      ).not.toHaveBeenCalled();
    });

    it('should return version conflict before a stale draft update', async () => {
      const reviewing = buildGigCandidate({
        status: GigCandidateStatus.Reviewing,
        version: 2,
      });
      gigCandidateRepositoryMock.findById.mockResolvedValue(reviewing);

      await expect(
        service.updateGigCandidateGigDraft({
          gigCandidateId: reviewing.id,
          expectedVersion: 1,
          gigDraft: {
            communityIds: ['507f1f77bcf86cd799439011'],
            title: 'Stale title',
          },
        }),
      ).rejects.toMatchObject({
        name: GigCandidateConflictError.name,
        command: GigCandidateCommand.UpdateDraft,
        reason: 'versionConflict',
      });
      expect(
        gigCandidateRepositoryMock.updateGigCandidateGigDraft,
      ).not.toHaveBeenCalled();
    });

    it('should return explicit conflict when a conditional draft update loses a race', async () => {
      const reviewing = buildGigCandidate({
        status: GigCandidateStatus.Reviewing,
      });
      gigCandidateRepositoryMock.findById.mockResolvedValue(reviewing);
      gigCandidateRepositoryMock.updateGigCandidateGigDraft.mockResolvedValue(
        null,
      );

      await expect(
        service.updateGigCandidateGigDraft({
          gigCandidateId: reviewing.id,
          expectedVersion: 0,
          gigDraft: {
            communityIds: ['507f1f77bcf86cd799439011'],
            title: 'Updated title',
          },
        }),
      ).rejects.toMatchObject({
        name: GigCandidateConflictError.name,
        command: GigCandidateCommand.UpdateDraft,
        reason: 'concurrentModification',
      });
    });
  });
});

interface GigCandidateOverrides extends Omit<
  Partial<GigCandidate>,
  'gigDraft'
> {
  gigDraft?: Partial<GigCandidate['gigDraft']>;
}

function buildGigCandidate(
  overrides: GigCandidateOverrides = {},
): GigCandidate {
  const gigDraft = {
    communityIds: ['507f1f77bcf86cd799439011'],
    ...overrides.gigDraft,
  };
  return {
    id: '507f1f77bcf86cd799439099',
    source: {
      type: GigSourceType.User,
      userId: '507f1f77bcf86cd799439088',
      origin: { type: GigSourceUserOriginType.Form },
    },
    version: 0,
    status: GigCandidateStatus.New,
    posts: [],
    createdAt: new Date('2026-08-24T10:00:00.000Z'),
    updatedAt: new Date('2026-08-24T10:00:00.000Z'),
    ...overrides,
    gigDraft,
  };
}

function buildGigApprovalResult(
  overrides: Partial<GigApprovalResult> = {},
): GigApprovalResult {
  return {
    id: '507f1f77bcf86cd799439011',
    communityIds: ['507f1f77bcf86cd799439011'],
    venueIds: ['507f1f77bcf86cd799439012'],
    publicId: 'radiohead-2026-06-12',
    title: 'Radiohead',
    date: Date.UTC(2026, 5, 12),
    ticketsUrl: 'https://tickets.example/radiohead',
    source: {
      type: GigSourceType.User,
      origin: {
        type: GigSourceUserOriginType.Messenger,
        messenger: Messenger.Telegram,
      },
    },
    version: 0,
    isVisible: true,
    ...overrides,
  };
}
