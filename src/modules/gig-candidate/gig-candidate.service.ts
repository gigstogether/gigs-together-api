import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { BucketService } from '@modules/bucket/bucket.service';
import type { BucketUploadInput } from '@modules/bucket/bucket.service';
import type { SupportedImageContentType } from '@shared/utils/image-file';
import type { User } from '../auth/types/user.types';
import { Messenger } from '@shared/types/messenger.enum';
import { TelegramGigCandidateService } from '../telegram/telegram-gig-candidate/telegram-gig-candidate.service';
import type { TelegramGigCandidatePostSendResult } from '../telegram/telegram-gig-candidate/telegram-gig-candidate.service.types';
import { mapPreparedGigPosterToTelegramInputFile } from '../telegram/utils/telegram-input-file.mapper';
import { AiService } from '../ai/ai.service';
import { GIG_TITLE_MAX_LENGTH } from '../gig/gig.constants';
import type { GigCandidateGigDraft } from '@modules/gig/types/gig.types';
import { CommunityService } from '@modules/community/community.service';
import { LocalityService } from '@modules/location/locality/locality.service';
import { VenueService } from '@modules/location/venue/venue.service';
import type { Locality } from '@modules/location/locality/types/locality.types';
import { GigSourceType } from '../gig/types/gig-source-type.enum';
import { GigSourceUserOriginType } from '../gig/types/gig-source-user-origin-type.enum';
import { formatTelegramErrorMessage } from '../telegram/utils/telegram-error';
import { PostEditKind } from '../telegram/telegram-composer.service.types';
import { GIG_CANDIDATE_REPOSITORY } from './repositories/gig-candidate.repository';
import type {
  CreateGigCandidateParams,
  GigCandidateRepository,
  SendGigCandidateToModerationRecordParams,
} from './repositories/gig-candidate.repository';
import type { V1CreateGigCandidateResponseBody } from './types/requests/v1-create-gig-candidate-response';
import type {
  GigCandidate,
  GigCandidateLocation,
  GigCandidateSourceMessengerUser,
} from './types/gig-candidate.types';
import type {
  GigPosterFile,
  PreparedGigPosterFile,
} from '../gig/types/gig-poster.types';
import { PostType } from '@shared/types/post-type.enum';
import { GigCandidateStatus } from './types/gig-candidate-status.enum';
import type {
  AdminGigCandidateListSortBy,
  AdminGigCandidateListSortOrder,
} from './gig-candidate-list-sort';
import {
  GigCandidateCommand,
  GigCandidateConflictError,
  getGigCandidateTransitionPolicy,
} from './gig-candidate-state-machine';
import { GigCandidateFeedbackService } from './gig-candidate-feedback.service';
import { GigCandidatePosterService } from './gig-candidate-poster/gig-candidate-poster.service';
import type { PrepareGigCandidateGigDraftPosterParams } from './gig-candidate-poster/gig-candidate-poster.service';
import { isGigCandidateSourceMessengerUser } from './gig-candidate-source.guards';
import {
  GIG_CANDIDATE_VENUE_MAX_COUNT,
  isValidSuggestedVenueNames,
} from './gig-candidate-venue-suggestions';
import { VENUE_NAME_MAX_LENGTH } from '@modules/location/venue/venue.constants';
import { normalizeVenueName } from '@modules/location/venue/venue.validators';
import { toGeographicSearchKey } from '@modules/location/geographic-name.validators';

export interface FindGigCandidatesParams {
  status: GigCandidateStatus;
  limit: number;
  sortBy?: AdminGigCandidateListSortBy;
  sortOrder?: AdminGigCandidateListSortOrder;
}

export interface CreateAdminGigCandidateParams {
  userId: string;
  localityId?: string;
  gigDraft: GigCandidateGigDraft;
  posterUrl?: string;
  posterFile?: GigPosterFile;
}

export interface CreateMessengerGigCandidateParams {
  messenger: Messenger;
  chatId: number;
  messageId: number;
  originalText?: string;
  image?: MessengerGigCandidateImage;
  userId?: string;
}

export interface MessengerGigCandidateImage {
  buffer: Buffer;
  telegramFileId: string;
  contentType: SupportedImageContentType;
}

export interface GigCandidateVenueSuggestionReplacement {
  suggestedVenueName: string;
  venueId: string;
}

export interface UpdateAdminGigCandidateGigDraftParams {
  gigCandidateId: string;
  expectedVersion: number;
  localityId?: string;
  gigDraft: GigCandidateGigDraft;
  posterUrl?: string;
  posterFile?: GigPosterFile;
  venueSuggestionReplacements?: GigCandidateVenueSuggestionReplacement[];
  removedVenueSuggestionNames?: string[];
}

export interface LookupGigDetailsParams {
  title: string;
  location: string;
}

export interface GigCandidateLookupGigDraft {
  title: string;
  date: string;
  endDate?: string;
  ticketsUrl: string;
  posterUrl?: string;
}

export interface GigCandidateLocationHint {
  locality: string;
  country: string;
  venue: string;
}

export interface GigCandidateLookupResult {
  gigDraft: GigCandidateLookupGigDraft;
  locationHint: GigCandidateLocationHint;
  locationMatch: GigCandidateLookupLocationMatch | null;
}

export interface GigCandidateLookupLocationMatch {
  countryIso: string;
  localityId: string;
  venueId?: string;
}

export interface SendGigCandidateToModerationParams {
  gigCandidateId: string;
  expectedVersion: number;
}

export interface RejectGigCandidateParams {
  gigCandidateId: string;
  expectedVersion: number;
  rejectedByUserId: string;
}

export interface UpdateGigCandidateGigDraftApplicationParams {
  gigCandidateId: string;
  expectedVersion: number;
  localityId?: string;
  gigDraft: GigCandidateGigDraft;
  posterFile?: PreparedGigPosterFile;
  suggestedVenueNames?: string[];
}

const DATE_YMD_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONGO_ID_RE = /^[a-f\d]{24}$/i;
const MESSENGER_GIG_CANDIDATE_IMAGE_KEY_PREFIX = 'suggestions';

export interface PublicGigCandidateInput {
  communityId: string;
  localityId: string;
  venueIds?: string[];
  suggestedVenueNames?: string[];
  title: string;
  date?: string;
  endDate?: string;
  ticketsUrl?: string;
  posterUrl?: string;
}

export interface CreatePublicGigCandidateParams {
  gig: PublicGigCandidateInput;
  user: User;
  posterFile?: GigPosterFile;
}

interface CreatedGigCandidate {
  gigCandidate: GigCandidate;
  posterFile?: PreparedGigPosterFile;
}

interface AdminGigCandidateLocationAssignment {
  locality?: Locality;
  localityId?: string;
  venueIds?: string[];
}

interface PreparedAdminGigCandidateGigDraft {
  gigDraft: GigCandidateGigDraft;
  location: AdminGigCandidateLocationAssignment;
}

interface ParsedCreateGigCandidateFields {
  communityId: string;
  localityId: string;
  venueIds?: string[];
  suggestedVenueNames?: string[];
  title: string;
  date?: string;
  endDate?: string;
  ticketsUrl?: string;
  posterUrl?: string;
}

interface StoreGigCandidateTelegramPostParams {
  gigCandidate: GigCandidate;
  postType: PostType.Intake | PostType.Moderation;
  telegramPost: TelegramGigCandidatePostSendResult | undefined;
}

@Injectable()
export class GigCandidateService {
  constructor(
    @Inject(GIG_CANDIDATE_REPOSITORY)
    private readonly gigCandidateRepository: GigCandidateRepository,
    private readonly gigCandidatePosterService: GigCandidatePosterService,
    private readonly telegramGigCandidateService: TelegramGigCandidateService,
    private readonly aiService: AiService,
    private readonly gigCandidateFeedbackService: GigCandidateFeedbackService,
    private readonly bucketService: BucketService,
    private readonly communityService: CommunityService,
    private readonly localityService: LocalityService,
    private readonly venueService: VenueService,
  ) {}

  private readonly logger = new Logger(GigCandidateService.name);

  async createPublicGigCandidate(
    params: CreatePublicGigCandidateParams,
  ): Promise<V1CreateGigCandidateResponseBody> {
    const created = await this.createPublicGigCandidateRecord(params);
    const saved = created.gigCandidate;
    const telegramPosterFile = mapPreparedGigPosterToTelegramInputFile(
      created.posterFile,
    );

    let telegramIntakePost: TelegramGigCandidatePostSendResult | undefined;
    try {
      const location = await this.getLocation(saved);
      telegramIntakePost =
        await this.telegramGigCandidateService.sendIntakePost({
          gigCandidate: saved,
          location,
          posterFile: telegramPosterFile,
        });
    } catch (e) {
      this.logTelegramFailure('sendGigCandidateIntakePost', saved.id, e);
    }

    await this.storeGigCandidateTelegramPostBestEffort({
      gigCandidate: saved,
      postType: PostType.Intake,
      telegramPost: telegramIntakePost,
    });
    await this.gigCandidateFeedbackService.sendBestEffort(saved, {
      kind: 'submitted',
      subject: saved.gigDraft.title,
    });

    return { id: saved.id };
  }

  async getByIdOrThrow(id: string): Promise<GigCandidate> {
    const record = await this.gigCandidateRepository.findById(id);
    if (!record) {
      throw new NotFoundException(`GigCandidate with ID ${id} not found`);
    }
    return record;
  }

  async getLocationsByCandidateId(
    gigCandidates: GigCandidate[],
  ): Promise<Map<string, GigCandidateLocation>> {
    const candidatesWithLocality = gigCandidates.flatMap((gigCandidate) =>
      gigCandidate.localityId === undefined
        ? []
        : [{ gigCandidate, localityId: gigCandidate.localityId }],
    );
    const candidatesWithVenues = gigCandidates.flatMap((gigCandidate) =>
      gigCandidate.gigDraft.venueIds === undefined
        ? []
        : [{ gigCandidate, venueIds: gigCandidate.gigDraft.venueIds }],
    );

    const candidateIdsWithLocality = new Set(
      candidatesWithLocality.map(({ gigCandidate }) => gigCandidate.id),
    );
    const candidateWithBothAssignments = candidatesWithVenues.find(
      ({ gigCandidate }) => candidateIdsWithLocality.has(gigCandidate.id),
    );
    if (candidateWithBothAssignments !== undefined) {
      throw new Error(
        `GigCandidate ${candidateWithBothAssignments.gigCandidate.id} has both Locality and Venue assignments.`,
      );
    }

    const [directLocalities, venueSelections] = await Promise.all([
      this.localityService.getLocalitiesByIds(
        candidatesWithLocality.map(({ localityId }) => localityId),
      ),
      this.venueService.getVenueSelections(
        candidatesWithVenues.map(({ venueIds }) => venueIds),
      ),
    ]);
    const locationsByCandidateId = new Map<string, GigCandidateLocation>();
    candidatesWithLocality.forEach(({ gigCandidate }, index) => {
      const locality = directLocalities[index];
      if (locality === undefined) {
        throw new Error('Loaded Locality must exist');
      }
      locationsByCandidateId.set(gigCandidate.id, {
        locality,
        venues: [],
      });
    });
    candidatesWithVenues.forEach(({ gigCandidate }, index) => {
      const venueSelection = venueSelections[index];
      if (venueSelection === undefined) {
        throw new Error('Loaded Venue selection must exist');
      }
      locationsByCandidateId.set(gigCandidate.id, venueSelection);
    });
    return locationsByCandidateId;
  }

  async getLocation(
    gigCandidate: GigCandidate,
  ): Promise<GigCandidateLocation | undefined> {
    const locationsByCandidateId = await this.getLocationsByCandidateId([
      gigCandidate,
    ]);
    return locationsByCandidateId.get(gigCandidate.id);
  }

  findById(id: string): Promise<GigCandidate | null> {
    return this.gigCandidateRepository.findById(id);
  }

  findMany(params: FindGigCandidatesParams): Promise<GigCandidate[]> {
    return this.gigCandidateRepository.findMany(params);
  }

  async createMessengerGigCandidate(
    params: CreateMessengerGigCandidateParams,
  ): Promise<GigCandidate> {
    if (params.messenger !== Messenger.Telegram) {
      throw new BadRequestException('messenger is invalid');
    }
    if (!Number.isSafeInteger(params.chatId) || params.chatId === 0) {
      throw new BadRequestException('chatId must be a non-zero safe integer');
    }
    if (!Number.isSafeInteger(params.messageId) || params.messageId <= 0) {
      throw new BadRequestException(
        'messageId must be a positive safe integer',
      );
    }
    if (
      params.originalText !== undefined &&
      params.originalText.trim() === ''
    ) {
      throw new BadRequestException(
        'originalText must be non-empty when provided',
      );
    }
    if (params.image !== undefined && params.image.buffer.length === 0) {
      throw new BadRequestException('image buffer must be non-empty');
    }
    if (
      params.image !== undefined &&
      params.image.telegramFileId.trim() === ''
    ) {
      throw new BadRequestException('image telegramFileId must be non-empty');
    }
    if (params.originalText === undefined && params.image === undefined) {
      throw new BadRequestException('originalText or image is required');
    }

    const gigCandidateId = this.gigCandidateRepository.createId();
    const source: GigCandidateSourceMessengerUser = {
      type: GigSourceType.User,
      origin: {
        type: GigSourceUserOriginType.Messenger,
        messenger: params.messenger,
        message: {
          chatId: params.chatId,
          messageId: params.messageId,
        },
      },
    };
    if (params.originalText !== undefined) {
      source.originalText = params.originalText;
    }
    if (params.image !== undefined) {
      const uploadInput: BucketUploadInput = {
        key: `${MESSENGER_GIG_CANDIDATE_IMAGE_KEY_PREFIX}/${randomUUID()}`,
        buffer: params.image.buffer,
        mimetype: params.image.contentType,
      };
      const bucketPath = await this.bucketService.upload(uploadInput);
      source.image = {
        bucketPath,
        telegramFileId: params.image.telegramFileId,
      };
    }
    if (params.userId !== undefined) {
      source.userId = params.userId;
    }

    // TODO: This is temporary while suggestions come from a single Community
    //  chat. Derive the Community assignment from the source chat when more
    //  chats are supported. The source Community does not determine the
    //  physical Locality of the suggested Gig.
    const community = await this.communityService.findByRoute({
      countryIso: 'ES',
      communitySlug: 'barcelona',
    });
    if (community === null || !community.isActive) {
      throw new InternalServerErrorException(
        'The Barcelona Community is unavailable for Telegram intake',
      );
    }

    return this.gigCandidateRepository.createGigCandidate({
      gigCandidateId,
      status: GigCandidateStatus.New,
      source,
      gigDraft: {
        communityIds: [community.id],
      },
    });
  }

  async submitMessengerGigCandidate(
    params: CreateMessengerGigCandidateParams,
  ): Promise<GigCandidate> {
    const saved = await this.createMessengerGigCandidate(params);

    let telegramIntakePost: TelegramGigCandidatePostSendResult | undefined;
    try {
      telegramIntakePost =
        await this.telegramGigCandidateService.sendIntakePost({
          gigCandidate: saved,
        });
    } catch (e) {
      this.logTelegramFailure('sendGigCandidateIntakePost', saved.id, e);
    }

    const withIntakePost = await this.storeGigCandidateTelegramPostBestEffort({
      gigCandidate: saved,
      postType: PostType.Intake,
      telegramPost: telegramIntakePost,
    });
    return withIntakePost ?? saved;
  }

  async createAdminGigCandidate(
    params: CreateAdminGigCandidateParams,
  ): Promise<GigCandidate> {
    const gigCandidateId = this.gigCandidateRepository.createId();
    const { gigDraft, location } = await this.prepareAdminGigCandidateGigDraft(
      params.gigDraft,
      params.localityId,
    );
    const posterParams: PrepareGigCandidateGigDraftPosterParams = {
      gigCandidateId,
      gigDraft,
      posterUrl: params.posterUrl,
      posterFile: params.posterFile,
      shouldUseDefaultPoster: true,
    };
    if (location.locality !== undefined) {
      posterParams.location = {
        name: location.locality.name,
        countryIso: location.locality.countryIso,
      };
    }
    const preparedPoster =
      await this.gigCandidatePosterService.prepareDraftPoster(posterParams);

    const createParams: CreateGigCandidateParams = {
      gigCandidateId,
      status: GigCandidateStatus.Reviewing,
      source: {
        type: GigSourceType.User,
        userId: params.userId,
        origin: { type: GigSourceUserOriginType.Admin },
      },
      gigDraft: preparedPoster.gigDraft,
    };
    if (location.localityId !== undefined) {
      createParams.localityId = location.localityId;
    }
    const saved =
      await this.gigCandidateRepository.createGigCandidate(createParams);

    const withModerationPost =
      await this.ensureGigCandidateModerationPostBestEffort(
        saved,
        preparedPoster.posterFile,
      );
    await this.gigCandidateFeedbackService.sendBestEffort(withModerationPost, {
      kind: 'acceptedForModeration',
      subject: withModerationPost.gigDraft.title,
    });
    return withModerationPost;
  }

  async updateAdminGigCandidateGigDraft(
    params: UpdateAdminGigCandidateGigDraftParams,
  ): Promise<GigCandidate> {
    const command = GigCandidateCommand.UpdateDraft;
    this.assertExpectedVersionIsValid(
      params.gigCandidateId,
      params.expectedVersion,
      command,
    );
    const currentGigCandidate = await this.getByIdOrThrow(
      params.gigCandidateId,
    );
    getGigCandidateTransitionPolicy({
      gigCandidateId: currentGigCandidate.id,
      status: currentGigCandidate.status,
      command,
    });
    this.assertExpectedVersionMatches(
      currentGigCandidate,
      params.expectedVersion,
      command,
    );

    const { gigDraft, location } = await this.prepareAdminGigCandidateGigDraft(
      params.gigDraft,
      params.localityId,
    );
    const suggestedVenueNames = this.getRemainingSuggestedVenueNames(
      currentGigCandidate,
      gigDraft,
      params,
    );
    const posterParams: PrepareGigCandidateGigDraftPosterParams = {
      gigCandidateId: currentGigCandidate.id,
      gigDraft,
      posterUrl: params.posterUrl,
      posterFile: params.posterFile,
      existingPoster: currentGigCandidate.gigDraft.poster,
      shouldUseDefaultPoster: false,
    };
    if (location.locality !== undefined) {
      posterParams.location = {
        name: location.locality.name,
        countryIso: location.locality.countryIso,
      };
    }
    const preparedPoster =
      await this.gigCandidatePosterService.prepareDraftPoster(posterParams);

    const updateParams: UpdateGigCandidateGigDraftApplicationParams = {
      gigCandidateId: params.gigCandidateId,
      expectedVersion: params.expectedVersion,
      localityId: location.localityId,
      gigDraft: preparedPoster.gigDraft,
      posterFile: preparedPoster.posterFile,
    };
    if (suggestedVenueNames !== undefined) {
      updateParams.suggestedVenueNames = suggestedVenueNames;
    }
    return this.updateGigCandidateGigDraft(updateParams);
  }

  async lookupGigDetails(
    params: LookupGigDetailsParams,
  ): Promise<GigCandidateLookupResult | null> {
    const lookup = await this.aiService.lookupGig({
      name: params.title,
      location: params.location,
    });
    if (lookup === null) {
      return null;
    }

    const gigDraft: GigCandidateLookupGigDraft = {
      title: lookup.title,
      date: lookup.date,
      ticketsUrl: lookup.ticketsUrl,
    };
    if (lookup.endDate !== undefined) {
      gigDraft.endDate = lookup.endDate;
    }
    if (lookup.posterUrl !== undefined) {
      gigDraft.posterUrl = lookup.posterUrl;
    }

    return {
      gigDraft,
      locationHint: { ...lookup.locationHint },
      locationMatch: await this.findLookupLocationMatch(lookup.locationHint),
    };
  }

  private async findLookupLocationMatch(
    hint: GigCandidateLocationHint,
  ): Promise<GigCandidateLookupLocationMatch | null> {
    const locality = await this.localityService.findUniqueLocalityByName({
      countryIso: hint.country,
      name: hint.locality,
    });
    if (locality === null) {
      return null;
    }

    const match: GigCandidateLookupLocationMatch = {
      countryIso: locality.countryIso,
      localityId: locality.id,
    };
    const venue = await this.venueService.findUniqueActiveVenueByName({
      localityId: locality.id,
      name: hint.venue,
    });
    if (venue !== null) {
      match.venueId = venue.id;
    }
    return match;
  }

  async sendGigCandidateToModeration(
    params: SendGigCandidateToModerationParams,
  ): Promise<GigCandidate> {
    const command = GigCandidateCommand.SendToModeration;
    this.assertExpectedVersionIsValid(
      params.gigCandidateId,
      params.expectedVersion,
      command,
    );

    const currentGigCandidate = await this.getByIdOrThrow(
      params.gigCandidateId,
    );
    const policy = getGigCandidateTransitionPolicy({
      gigCandidateId: currentGigCandidate.id,
      status: currentGigCandidate.status,
      command,
    });
    let reviewingGigCandidate = currentGigCandidate;
    let didTransition = false;
    let moderationPosterFile: PreparedGigPosterFile | undefined;

    if (!policy.isIdempotent) {
      this.assertExpectedVersionMatches(
        currentGigCandidate,
        params.expectedVersion,
        command,
      );

      const hasSourceImage =
        isGigCandidateSourceMessengerUser(currentGigCandidate.source) &&
        currentGigCandidate.source.image !== undefined;
      const preparedPoster =
        await this.gigCandidatePosterService.prepareDraftPoster({
          gigCandidateId: currentGigCandidate.id,
          gigDraft: currentGigCandidate.gigDraft,
          existingPoster: currentGigCandidate.gigDraft.poster,
          shouldUseDefaultPoster: !hasSourceImage,
        });
      const moderationPoster = preparedPoster.gigDraft.poster;
      const repositoryParams: SendGigCandidateToModerationRecordParams = {
        gigCandidateId: params.gigCandidateId,
        expectedVersion: params.expectedVersion,
      };
      if (moderationPoster !== undefined) {
        repositoryParams.poster = moderationPoster;
      }

      const updated =
        await this.gigCandidateRepository.sendGigCandidateToModeration(
          repositoryParams,
        );
      if (updated) {
        reviewingGigCandidate = updated;
        didTransition = true;
        moderationPosterFile = preparedPoster.posterFile;
      } else {
        const latest = await this.getByIdOrThrow(params.gigCandidateId);
        const latestPolicy = getGigCandidateTransitionPolicy({
          gigCandidateId: latest.id,
          status: latest.status,
          command,
        });
        if (!latestPolicy.isIdempotent) {
          return this.throwConditionalWriteConflict(
            latest,
            params.expectedVersion,
            command,
          );
        }
        reviewingGigCandidate = latest;
      }
    }

    const withModerationPost =
      await this.ensureGigCandidateModerationPostBestEffort(
        reviewingGigCandidate,
        moderationPosterFile,
      );
    await this.updateGigCandidateIntakePostAfterModerationBestEffort(
      withModerationPost,
    );
    if (didTransition) {
      await this.gigCandidateFeedbackService.sendBestEffort(
        withModerationPost,
        {
          kind: 'acceptedForModeration',
          subject: withModerationPost.gigDraft.title,
        },
      );
    }

    return withModerationPost;
  }

  async rejectGigCandidate(
    params: RejectGigCandidateParams,
  ): Promise<GigCandidate> {
    const command = GigCandidateCommand.Reject;
    this.assertExpectedVersionIsValid(
      params.gigCandidateId,
      params.expectedVersion,
      command,
    );

    const gigCandidate = await this.getByIdOrThrow(params.gigCandidateId);
    getGigCandidateTransitionPolicy({
      gigCandidateId: gigCandidate.id,
      status: gigCandidate.status,
      command,
    });
    this.assertExpectedVersionMatches(
      gigCandidate,
      params.expectedVersion,
      command,
    );

    const updated = await this.gigCandidateRepository.rejectGigCandidate({
      ...params,
      rejectedAt: new Date(),
    });
    if (updated) {
      await this.updateRejectedGigCandidatePostBestEffort(
        updated,
        gigCandidate.status,
      );
      await this.gigCandidateFeedbackService.sendBestEffort(updated, {
        kind: 'rejected',
        subject: updated.gigDraft.title,
      });
      return updated;
    }

    const latest = await this.getByIdOrThrow(params.gigCandidateId);
    getGigCandidateTransitionPolicy({
      gigCandidateId: latest.id,
      status: latest.status,
      command,
    });
    return this.throwConditionalWriteConflict(
      latest,
      params.expectedVersion,
      command,
    );
  }

  async updateGigCandidateGigDraft(
    params: UpdateGigCandidateGigDraftApplicationParams,
  ): Promise<GigCandidate> {
    const { posterFile, ...repositoryParams } = params;
    const command = GigCandidateCommand.UpdateDraft;
    this.assertExpectedVersionIsValid(
      params.gigCandidateId,
      params.expectedVersion,
      command,
    );

    const gigCandidate = await this.getByIdOrThrow(params.gigCandidateId);
    getGigCandidateTransitionPolicy({
      gigCandidateId: gigCandidate.id,
      status: gigCandidate.status,
      command,
    });
    this.assertExpectedVersionMatches(
      gigCandidate,
      params.expectedVersion,
      command,
    );

    const updated =
      await this.gigCandidateRepository.updateGigCandidateGigDraft(
        repositoryParams,
      );
    if (updated) {
      return this.updateGigCandidateModerationPostBestEffort(
        updated,
        posterFile,
      );
    }

    const latest = await this.getByIdOrThrow(params.gigCandidateId);
    getGigCandidateTransitionPolicy({
      gigCandidateId: latest.id,
      status: latest.status,
      command,
    });
    return this.throwConditionalWriteConflict(
      latest,
      params.expectedVersion,
      command,
    );
  }

  private async createPublicGigCandidateRecord(
    params: CreatePublicGigCandidateParams,
  ): Promise<CreatedGigCandidate> {
    const { gig: rawGig, user, posterFile } = params;
    const gig = this.parseAndValidateCreateBody(rawGig);

    let dateMs: number | undefined;
    if (gig.date !== undefined) {
      dateMs = this.parseDateMs(gig.date, 'date');
    }
    let endDateMs: number | undefined;
    if (gig.endDate !== undefined) {
      endDateMs = this.parseDateMs(gig.endDate, 'endDate');
    }

    const id = this.gigCandidateRepository.createId();
    const communityIds = await this.communityService.requireActiveCommunityIds([
      gig.communityId,
    ]);
    const gigDraft: GigCandidateGigDraft = {
      communityIds,
      title: gig.title,
    };
    if (dateMs !== undefined) {
      gigDraft.date = dateMs;
    }
    if (endDateMs !== undefined) {
      gigDraft.endDate = endDateMs;
    }
    if (gig.ticketsUrl !== undefined) {
      gigDraft.ticketsUrl = gig.ticketsUrl;
    }

    let localityId: string | undefined;
    let locality: Locality;
    if (gig.venueIds === undefined) {
      try {
        locality = await this.localityService.getLocalityById(gig.localityId);
      } catch (e) {
        if (!(e instanceof NotFoundException)) {
          throw e;
        }
        throw new BadRequestException(
          'localityId must reference an existing Locality',
          { cause: e },
        );
      }
      localityId = gig.localityId;
    } else {
      const venueSelection = await this.venueService.getActiveVenueSelection(
        gig.venueIds,
      );
      if (venueSelection.locality.id !== gig.localityId) {
        throw new BadRequestException(
          'venueIds must reference Venues in the selected Locality',
        );
      }
      locality = venueSelection.locality;
      gigDraft.venueIds = gig.venueIds;
      const selectedNameKeys = new Set(
        venueSelection.venues.flatMap((venue) =>
          [venue.name, ...venue.aliases].map(toGeographicSearchKey),
        ),
      );
      if (
        gig.suggestedVenueNames?.some((name) =>
          selectedNameKeys.has(toGeographicSearchKey(name)),
        )
      ) {
        throw new BadRequestException(
          'suggestedVenueNames must not duplicate selected Venues',
        );
      }
    }

    const preparedPoster =
      await this.gigCandidatePosterService.prepareDraftPoster({
        gigCandidateId: id,
        gigDraft: this.normalizeGigCandidateEndDate(gigDraft),
        location: {
          name: locality.name,
          countryIso: locality.countryIso,
        },
        posterUrl: gig.posterUrl,
        posterFile,
        shouldUseDefaultPoster: false,
      });

    const createParams: CreateGigCandidateParams = {
      gigCandidateId: id,
      status: GigCandidateStatus.New,
      source: {
        type: GigSourceType.User,
        userId: user.userId,
        origin: { type: GigSourceUserOriginType.Form },
      },
      gigDraft: preparedPoster.gigDraft,
    };
    if (localityId !== undefined) {
      createParams.localityId = localityId;
    }

    if (gig.suggestedVenueNames !== undefined) {
      createParams.suggestedVenueNames = gig.suggestedVenueNames;
    }

    const gigCandidate =
      await this.gigCandidateRepository.createGigCandidate(createParams);

    const result: CreatedGigCandidate = { gigCandidate };
    if (preparedPoster.posterFile !== undefined) {
      result.posterFile = preparedPoster.posterFile;
    }
    return result;
  }

  private getRemainingSuggestedVenueNames(
    gigCandidate: GigCandidate,
    gigDraft: GigCandidateGigDraft,
    changes: UpdateAdminGigCandidateGigDraftParams,
  ): string[] | undefined {
    const replacements = changes.venueSuggestionReplacements ?? [];
    const removedNames = changes.removedVenueSuggestionNames ?? [];
    if (replacements.length === 0 && removedNames.length === 0)
      return undefined;
    if (gigCandidate.suggestedVenueNames === undefined) {
      throw new BadRequestException(
        'GigCandidate has no pending venue suggestions',
      );
    }

    const remaining = new Set(gigCandidate.suggestedVenueNames);
    for (const replacement of replacements) {
      if (!remaining.delete(replacement.suggestedVenueName)) {
        throw new BadRequestException(
          'venueSuggestionReplacements must reference unique pending suggestions',
        );
      }
      const venueId = this.requireMongoId(
        replacement.venueId,
        'venueSuggestionReplacements.venueId',
      );
      if (!gigDraft.venueIds?.includes(venueId)) {
        throw new BadRequestException(
          'Every replacement Venue must be included in gigDraft.venueIds',
        );
      }
    }
    for (const name of removedNames) {
      if (!remaining.delete(name)) {
        throw new BadRequestException(
          'removedVenueSuggestionNames must reference unique pending suggestions not being replaced',
        );
      }
    }
    return [...remaining];
  }

  private async getAdminLocationAssignment(
    rawLocalityId: string | undefined,
    rawVenueIds: string[] | undefined,
  ): Promise<AdminGigCandidateLocationAssignment> {
    if (rawLocalityId === undefined && rawVenueIds === undefined) {
      return {};
    }
    if (rawLocalityId === undefined) {
      throw new BadRequestException(
        'localityId is required when venueIds are provided',
      );
    }

    const localityId = this.requireMongoId(rawLocalityId, 'localityId');
    if (rawVenueIds === undefined) {
      try {
        const locality = await this.localityService.getLocalityById(localityId);
        return { locality, localityId };
      } catch (e) {
        if (!(e instanceof NotFoundException)) {
          throw e;
        }
        throw new BadRequestException(
          'localityId must reference an existing Locality',
          { cause: e },
        );
      }
    }

    const venueIds = rawVenueIds.map((venueId, index) =>
      this.requireMongoId(venueId, `venueIds[${index}]`),
    );
    const venueSelection =
      await this.venueService.getActiveVenueSelection(venueIds);
    if (venueSelection.locality.id !== localityId) {
      throw new BadRequestException(
        'venueIds must reference Venues in the selected Locality',
      );
    }
    return {
      locality: venueSelection.locality,
      venueIds: venueSelection.venues.map((venue) => venue.id),
    };
  }

  private normalizeGigCandidateEndDate(
    sourceGigDraft: GigCandidateGigDraft,
  ): GigCandidateGigDraft {
    const gigDraft = { ...sourceGigDraft };
    if (gigDraft.date !== undefined && gigDraft.endDate === gigDraft.date) {
      delete gigDraft.endDate;
    }
    return gigDraft;
  }

  private async prepareAdminGigCandidateGigDraft(
    sourceGigDraft: GigCandidateGigDraft,
    localityId: string | undefined,
  ): Promise<PreparedAdminGigCandidateGigDraft> {
    const communityIds = await this.communityService.requireActiveCommunityIds(
      sourceGigDraft.communityIds,
    );
    const location = await this.getAdminLocationAssignment(
      localityId,
      sourceGigDraft.venueIds,
    );
    const gigDraft: GigCandidateGigDraft = {
      ...sourceGigDraft,
      communityIds,
    };
    delete gigDraft.venueIds;
    if (location.venueIds !== undefined) {
      gigDraft.venueIds = location.venueIds;
    }

    return {
      gigDraft: this.normalizeGigCandidateEndDate(gigDraft),
      location,
    };
  }

  private parseAndValidateCreateBody(
    raw: PublicGigCandidateInput,
  ): ParsedCreateGigCandidateFields {
    const communityId = this.requireMongoId(raw.communityId, 'communityId');
    const localityId = this.requireMongoId(raw.localityId, 'localityId');
    const venueIds = this.optionalMongoIdArray(raw.venueIds, 'venueIds');
    const suggestedVenueNames = this.parseSuggestedVenueNames(
      raw.suggestedVenueNames,
    );
    if (
      (venueIds?.length ?? 0) + (suggestedVenueNames?.length ?? 0) >
      GIG_CANDIDATE_VENUE_MAX_COUNT
    ) {
      throw new BadRequestException(
        `venueIds and suggestedVenueNames must contain at most ${GIG_CANDIDATE_VENUE_MAX_COUNT} Venues in total`,
      );
    }
    if (venueIds !== undefined && new Set(venueIds).size !== venueIds.length) {
      throw new BadRequestException('venueIds must not contain duplicates');
    }
    const title = this.requireNonEmptyString(raw.title, 'title');
    if (title.length > GIG_TITLE_MAX_LENGTH) {
      throw new BadRequestException(
        `title must contain at most ${GIG_TITLE_MAX_LENGTH} characters`,
      );
    }
    const date = this.optionalNonEmptyString(raw.date);
    if (date !== undefined && !DATE_YMD_RE.test(date)) {
      throw new BadRequestException('date must be in YYYY-MM-DD format');
    }

    const endDate = this.optionalNonEmptyString(raw.endDate);
    if (endDate !== undefined && !DATE_YMD_RE.test(endDate)) {
      throw new BadRequestException('endDate must be in YYYY-MM-DD format');
    }

    if (endDate !== undefined && date === undefined) {
      throw new BadRequestException(
        'date is required when endDate is provided',
      );
    }
    if (endDate !== undefined && date !== undefined && endDate < date) {
      throw new BadRequestException('endDate must be on or after date');
    }

    const ticketsUrl = this.optionalNonEmptyString(raw.ticketsUrl);
    if (ticketsUrl !== undefined) {
      try {
        new URL(ticketsUrl);
      } catch {
        throw new BadRequestException('ticketsUrl must be a valid URL');
      }
    }

    const posterUrl = this.optionalNonEmptyString(raw.posterUrl);
    // TODO: Allow posterUrl again after external downloads reject private-network targets,
    //  validate every redirect, and enforce a response-size limit.
    if (posterUrl !== undefined) {
      throw new BadRequestException('posterUrl is temporarily disabled');
    }

    const parsed: ParsedCreateGigCandidateFields = {
      communityId,
      localityId,
      title,
    };
    if (date !== undefined) {
      parsed.date = date;
    }
    if (venueIds !== undefined) {
      parsed.venueIds = venueIds;
    }
    if (suggestedVenueNames !== undefined) {
      parsed.suggestedVenueNames = suggestedVenueNames;
    }
    if (endDate !== undefined) {
      parsed.endDate = endDate;
    }
    if (ticketsUrl !== undefined) {
      parsed.ticketsUrl = ticketsUrl;
    }
    if (posterUrl !== undefined) {
      parsed.posterUrl = posterUrl;
    }

    return parsed;
  }

  private parseSuggestedVenueNames(value: unknown): string[] | undefined {
    if (value === undefined) return undefined;
    if (!Array.isArray(value)) {
      throw new BadRequestException(
        'suggestedVenueNames must be an array of strings',
      );
    }
    if (value.length === 0) return undefined;
    const names = value.map((name: unknown, index) => {
      if (typeof name !== 'string') {
        throw new BadRequestException(
          `suggestedVenueNames[${index}] must be a string`,
        );
      }
      return normalizeVenueName(name);
    });
    if (!isValidSuggestedVenueNames(names)) {
      throw new BadRequestException(
        `suggestedVenueNames must contain at most ${GIG_CANDIDATE_VENUE_MAX_COUNT} unique non-empty Venue names of at most ${VENUE_NAME_MAX_LENGTH} characters`,
      );
    }
    return names;
  }

  private requireMongoId(value: unknown, field: string): string {
    const id = this.requireNonEmptyString(value, field).toLowerCase();
    if (!MONGO_ID_RE.test(id)) {
      throw new BadRequestException(`${field} must be a valid ObjectId`);
    }
    return id;
  }

  private optionalMongoIdArray(
    value: unknown,
    field: string,
  ): string[] | undefined {
    if (value === undefined || value === null) {
      return undefined;
    }
    if (!Array.isArray(value)) {
      throw new BadRequestException(`${field} must be an array`);
    }

    return value.map((item, index) =>
      this.requireMongoId(item, `${field}[${index}]`),
    );
  }

  private requireNonEmptyString(value: unknown, field: string): string {
    if (typeof value !== 'string' || value.trim() === '') {
      throw new BadRequestException(`${field} is required`);
    }
    return value.trim();
  }

  private optionalNonEmptyString(value: unknown): string | undefined {
    if (value === undefined || value === null) {
      return undefined;
    }
    if (typeof value !== 'string') {
      throw new BadRequestException('Expected a string value');
    }
    const trimmed = value.trim();
    return trimmed === '' ? undefined : trimmed;
  }

  private parseDateMs(ymd: string, field: string): number {
    const parsed = new Date(`${ymd}T00:00:00.000Z`);
    const ms = parsed.getTime();
    if (!Number.isFinite(ms) || parsed.toISOString().slice(0, 10) !== ymd) {
      throw new BadRequestException(`${field} must be a valid date`);
    }
    return ms;
  }

  private async ensureGigCandidateModerationPostBestEffort(
    gigCandidate: GigCandidate,
    posterFile?: PreparedGigPosterFile,
  ): Promise<GigCandidate> {
    if (this.findTelegramPost(gigCandidate, PostType.Moderation)) {
      return gigCandidate;
    }

    let telegramModerationPost: TelegramGigCandidatePostSendResult | undefined;
    try {
      const telegramPosterFile =
        mapPreparedGigPosterToTelegramInputFile(posterFile);
      const location = await this.getLocation(gigCandidate);
      telegramModerationPost =
        await this.telegramGigCandidateService.sendModerationPost({
          gigCandidate,
          location,
          posterFile: telegramPosterFile,
        });
    } catch (e) {
      this.logTelegramFailure(
        'sendGigCandidateModerationPost',
        gigCandidate.id,
        e,
      );
      return gigCandidate;
    }

    const stored = await this.storeGigCandidateTelegramPostBestEffort({
      gigCandidate,
      postType: PostType.Moderation,
      telegramPost: telegramModerationPost,
    });
    return stored ?? gigCandidate;
  }

  private async storeGigCandidateTelegramPostBestEffort(
    params: StoreGigCandidateTelegramPostParams,
  ): Promise<GigCandidate | null> {
    const { gigCandidate, postType, telegramPost } = params;
    if (!telegramPost) {
      this.logger.warn(
        `Telegram ${postType} send returned no message for gigCandidateId=${gigCandidate.id}`,
      );
      return null;
    }

    try {
      const postDate = telegramPost.sentAtSeconds * 1_000; // Telegram date is Unix seconds; post date is Unix ms
      let post: GigCandidate['posts'][number];
      if (telegramPost.fileId !== undefined) {
        post = {
          id: telegramPost.messageId,
          chatId: telegramPost.chatId,
          fileId: telegramPost.fileId,
          to: Messenger.Telegram,
          type: postType,
          date: postDate,
        };
      } else {
        if (postType !== PostType.Intake) {
          this.logger.error(
            `Telegram ${postType} post has no fileId for gigCandidateId=${gigCandidate.id}`,
          );
          return null;
        }
        post = {
          id: telegramPost.messageId,
          chatId: telegramPost.chatId,
          to: Messenger.Telegram,
          type: PostType.Intake,
          date: postDate,
        };
      }

      const updated =
        await this.gigCandidateRepository.appendGigCandidatePostIfAbsent({
          gigCandidateId: gigCandidate.id,
          expectedVersion: gigCandidate.version,
          post,
        });
      if (updated) {
        return updated;
      }

      const latest = await this.getByIdOrThrow(gigCandidate.id);
      if (this.findTelegramPost(latest, postType)) {
        return latest;
      }

      this.logger.error(
        `Telegram ${postType} reference was not stored for gigCandidateId=${gigCandidate.id} expectedVersion=${gigCandidate.version}`,
      );
      return latest;
    } catch (e) {
      this.logger.error(
        `Persisting Telegram ${postType} reference failed for gigCandidateId=${gigCandidate.id}: ${formatTelegramErrorMessage(e)}`,
      );
      return null;
    }
  }

  private async updateGigCandidateIntakePostAfterModerationBestEffort(
    gigCandidate: GigCandidate,
  ): Promise<void> {
    const intakePost = this.findTelegramPost(gigCandidate, PostType.Intake);
    const moderationPost = this.findTelegramPost(
      gigCandidate,
      PostType.Moderation,
    );
    if (!intakePost || !moderationPost) {
      return;
    }

    try {
      const location = await this.getLocation(gigCandidate);
      await this.telegramGigCandidateService.updateIntakePostAfterModeration({
        gigCandidate,
        location,
        intakePost,
        moderationPost,
      });
    } catch (e) {
      this.logTelegramFailure(
        'updateGigCandidateIntakePostAfterModeration',
        gigCandidate.id,
        e,
      );
    }
  }

  private async updateRejectedGigCandidatePostBestEffort(
    gigCandidate: GigCandidate,
    previousStatus: GigCandidateStatus,
  ): Promise<void> {
    let postType: PostType.Intake | PostType.Moderation;
    switch (previousStatus) {
      case GigCandidateStatus.New:
        postType = PostType.Intake;
        break;
      case GigCandidateStatus.Reviewing:
        postType = PostType.Moderation;
        break;
      default:
        return;
    }
    const post = this.findTelegramPost(gigCandidate, postType);
    if (!post) {
      return;
    }

    try {
      const location = await this.getLocation(gigCandidate);
      await this.telegramGigCandidateService.updateRejectedPost({
        gigCandidate,
        location,
        post,
      });
    } catch (e) {
      this.logTelegramFailure(
        'updateRejectedGigCandidatePost',
        gigCandidate.id,
        e,
      );
    }
  }

  private async updateGigCandidateModerationPostBestEffort(
    gigCandidate: GigCandidate,
    posterFile?: PreparedGigPosterFile,
  ): Promise<GigCandidate> {
    const moderationPost = this.findTelegramPost(
      gigCandidate,
      PostType.Moderation,
    );
    if (!moderationPost) {
      return gigCandidate;
    }

    try {
      const isMediaUpdateRequired = posterFile !== undefined;
      const telegramPosterFile =
        mapPreparedGigPosterToTelegramInputFile(posterFile);
      const location = await this.getLocation(gigCandidate);
      const edited = await this.telegramGigCandidateService.editPost({
        gigCandidate,
        location,
        post: moderationPost,
        isMediaUpdateRequired,
        posterFile: telegramPosterFile,
      });
      if (!isMediaUpdateRequired) {
        return gigCandidate;
      }
      if (edited.kind !== PostEditKind.Media) {
        this.logger.warn(
          `Telegram moderation media was not updated for gigCandidateId=${gigCandidate.id}`,
        );
        return gigCandidate;
      }
      if (edited.fileId === undefined) {
        this.logger.error(
          `Telegram moderation media update returned no photo fileId for gigCandidateId=${gigCandidate.id}`,
        );
        return gigCandidate;
      }

      const updated =
        await this.gigCandidateRepository.updateGigCandidateModerationPostFileId(
          {
            gigCandidateId: gigCandidate.id,
            expectedVersion: gigCandidate.version,
            messageId: moderationPost.id,
            chatId: moderationPost.chatId,
            fileId: edited.fileId,
          },
        );
      if (updated) {
        return updated;
      }

      this.logger.error(
        `Telegram moderation fileId was not stored for gigCandidateId=${gigCandidate.id} expectedVersion=${gigCandidate.version}`,
      );
    } catch (e) {
      this.logTelegramFailure('editGigCandidatePost', gigCandidate.id, e);
    }
    return gigCandidate;
  }

  private findTelegramPost(
    gigCandidate: GigCandidate,
    postType: PostType.Intake | PostType.Moderation,
  ): GigCandidate['posts'][number] | undefined {
    return gigCandidate.posts.find(
      (post) => post.to === Messenger.Telegram && post.type === postType,
    );
  }

  private logTelegramFailure(
    operation: string,
    gigCandidateId: string,
    e: unknown,
  ): void {
    this.logger.warn(
      `${operation} failed for gigCandidateId=${gigCandidateId}: ${formatTelegramErrorMessage(e)}`,
    );
  }

  private assertExpectedVersionIsValid(
    gigCandidateId: string,
    expectedVersion: number,
    command: GigCandidateCommand,
  ): void {
    if (Number.isInteger(expectedVersion) && expectedVersion >= 0) {
      return;
    }

    throw new GigCandidateConflictError({
      gigCandidateId,
      command,
      reason: 'versionConflict',
      message: `Expected version for GigCandidate ${gigCandidateId} must be a non-negative integer.`,
    });
  }

  private assertExpectedVersionMatches(
    gigCandidate: GigCandidate,
    expectedVersion: number,
    command: GigCandidateCommand,
  ): void {
    if (gigCandidate.version === expectedVersion) {
      return;
    }

    throw new GigCandidateConflictError({
      gigCandidateId: gigCandidate.id,
      command,
      reason: 'versionConflict',
      message: `GigCandidate ${gigCandidate.id} version conflict: expected ${expectedVersion}, current ${gigCandidate.version}.`,
    });
  }

  private throwConditionalWriteConflict(
    gigCandidate: GigCandidate,
    expectedVersion: number,
    command: GigCandidateCommand,
  ): never {
    if (gigCandidate.version !== expectedVersion) {
      this.assertExpectedVersionMatches(gigCandidate, expectedVersion, command);
    }

    throw new GigCandidateConflictError({
      gigCandidateId: gigCandidate.id,
      command,
      reason: 'concurrentModification',
      message: `GigCandidate ${gigCandidate.id} changed concurrently during ${command}.`,
    });
  }
}
