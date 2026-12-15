import { BadRequestException } from '@nestjs/common';

import { msToYmd } from '@shared/utils/date-formatter';
import { ADMIN_GIG_CANDIDATE_LIST_DEFAULT_LIMIT } from '@modules/gig-candidate/gig-candidate-list-sort';
import type {
  CreateAdminGigCandidateParams,
  GigCandidateLookupResult,
  UpdateAdminGigCandidateGigDraftParams,
} from '@modules/gig-candidate/gig-candidate.service';
import type { GigPosterFile } from '@modules/gig/types/gig-poster.types';
import { GIG_TITLE_MAX_LENGTH } from '@modules/gig/gig.constants';
import { GigSourceType } from '@modules/gig/types/gig-source-type.enum';
import { GigSourceUserOriginType } from '@modules/gig/types/gig-source-user-origin-type.enum';
import { isGigCandidateSourceMessengerUser } from '@modules/gig-candidate/gig-candidate-source.guards';
import type {
  AdminGigCandidateDetails,
  GetAdminGigCandidatesParams,
} from './admin-gig-candidate.types';
import type { V1AdminGigCandidatesGetQueryDto } from './types/requests/v1-admin-gig-candidates-get-query';
import { mapAdminGigCandidateStatusQuery } from './types/requests/v1-admin-gig-candidates-get-query';
import type {
  V1AdminCreateGigCandidateRequestBody,
  V1AdminGigCandidateGigDraftRequestBody,
  V1AdminGigCandidateLookupResponseBody,
  V1AdminUpdateGigCandidateGigDraftRequestBody,
} from './types/requests/v1-admin-gig-candidate-requests';
import type {
  V1AdminGigCandidateProviderReferenceResponseBody,
  V1AdminGigCandidateIdentifiedUserSourceResponseBody,
  V1AdminGigCandidateMessengerUserSourceResponseBody,
  V1AdminGigCandidateOriginalMessageResponseBody,
  V1AdminGigCandidateLocalityResponseBody,
  V1AdminGigCandidateResponseBody,
  V1AdminGigCandidatesListResponseBody,
  V1AdminGigCandidateSourceResponseBody,
} from './types/requests/v1-admin-gig-candidates-response';

interface MapV1AdminCreateGigCandidateRequestParams {
  body: V1AdminCreateGigCandidateRequestBody;
  userId: string;
  posterFile?: Express.Multer.File;
}

interface MapV1AdminUpdateGigCandidateGigDraftRequestParams {
  body: V1AdminUpdateGigCandidateGigDraftRequestBody;
  gigCandidateId: string;
  posterFile?: Express.Multer.File;
}

interface MappedV1AdminGigCandidateGigDraftRequest {
  gigDraft: AdminGigCandidateDetails['gigDraft'];
  posterUrl?: string;
}

export function mapV1AdminGigCandidatesQuery(
  query: V1AdminGigCandidatesGetQueryDto,
): GetAdminGigCandidatesParams {
  return {
    status: mapAdminGigCandidateStatusQuery(query.status),
    limit: query.limit ?? ADMIN_GIG_CANDIDATE_LIST_DEFAULT_LIMIT,
    sortBy: query.sortBy,
    sortOrder: query.sortOrder,
  };
}

export function mapV1AdminGigCandidateResponse(
  gigCandidate: AdminGigCandidateDetails,
): V1AdminGigCandidateResponseBody {
  const { gigDraft } = gigCandidate;

  const response: V1AdminGigCandidateResponseBody = {
    id: gigCandidate.id,
    source: mapV1AdminGigCandidateSourceResponse(gigCandidate.source),
    gigDraft: {
      communityIds: [...gigDraft.communityIds],
      title: gigDraft.title,
      date: msToYmd(gigDraft.date),
      endDate: msToYmd(gigDraft.endDate),
      ticketsUrl: gigDraft.ticketsUrl,
      posterUrl: gigCandidate.posterUrl,
    },
    status: gigCandidate.status,
    version: gigCandidate.version,
    intakePostUrl: gigCandidate.intakePostUrl,
    intakePostDate: gigCandidate.intakePostDate,
    moderationPostUrl: gigCandidate.moderationPostUrl,
    moderationPostDate: gigCandidate.moderationPostDate,
    linkedGigPublicId: gigCandidate.linkedGigPublicId,
    approvedAt: gigCandidate.approvedAt?.toISOString(),
    approvedByUserId: gigCandidate.approvedByUserId,
    rejectedAt: gigCandidate.rejectedAt?.toISOString(),
    rejectedByUserId: gigCandidate.rejectedByUserId,
    createdAt: gigCandidate.createdAt.toISOString(),
    updatedAt: gigCandidate.updatedAt.toISOString(),
  };
  if (gigDraft.venueIds !== undefined) {
    response.gigDraft.venueIds = [...gigDraft.venueIds];
  }
  if (gigCandidate.suggestedVenueNames !== undefined) {
    response.suggestedVenueNames = [...gigCandidate.suggestedVenueNames];
  }
  if (gigCandidate.location !== undefined) {
    const locality: V1AdminGigCandidateLocalityResponseBody = {
      id: gigCandidate.location.locality.id,
      countryIso: gigCandidate.location.locality.countryIso,
      name: gigCandidate.location.locality.name,
    };
    if (gigCandidate.location.locality.qualifier !== undefined) {
      locality.qualifier = gigCandidate.location.locality.qualifier;
    }
    response.locality = locality;
    response.venues = gigCandidate.location.venues.map((venue) => ({
      id: venue.id,
      name: venue.name,
    }));
  }
  if (gigCandidate.originalMessage !== undefined) {
    const originalMessage: V1AdminGigCandidateOriginalMessageResponseBody = {
      url: gigCandidate.originalMessage.url,
    };
    if (gigCandidate.originalMessage.text !== undefined) {
      originalMessage.text = gigCandidate.originalMessage.text;
    }
    if (gigCandidate.originalMessage.imageUrl !== undefined) {
      originalMessage.imageUrl = gigCandidate.originalMessage.imageUrl;
    }
    response.originalMessage = originalMessage;
  }
  return response;
}

export function mapV1AdminCreateGigCandidateRequest(
  params: MapV1AdminCreateGigCandidateRequestParams,
): CreateAdminGigCandidateParams {
  const mapped = mapV1AdminGigCandidateGigDraftRequest(params.body.gigDraft);
  const result: CreateAdminGigCandidateParams = {
    userId: params.userId,
    gigDraft: mapped.gigDraft,
    posterUrl: mapped.posterUrl,
    posterFile: mapV1AdminGigCandidatePosterFile(params.posterFile),
  };
  if (params.body.localityId !== undefined) {
    result.localityId = params.body.localityId;
  }
  return result;
}

export function mapV1AdminUpdateGigCandidateGigDraftRequest(
  params: MapV1AdminUpdateGigCandidateGigDraftRequestParams,
): UpdateAdminGigCandidateGigDraftParams {
  const mapped = mapV1AdminGigCandidateGigDraftRequest(params.body.gigDraft);
  const result: UpdateAdminGigCandidateGigDraftParams = {
    gigCandidateId: params.gigCandidateId,
    expectedVersion: params.body.expectedVersion,
    gigDraft: mapped.gigDraft,
    posterUrl: mapped.posterUrl,
    posterFile: mapV1AdminGigCandidatePosterFile(params.posterFile),
  };
  if (params.body.localityId !== undefined) {
    result.localityId = params.body.localityId;
  }
  if (params.body.venueSuggestionReplacements !== undefined) {
    result.venueSuggestionReplacements =
      params.body.venueSuggestionReplacements.map((replacement) => ({
        suggestedVenueName: replacement.suggestedVenueName,
        venueId: replacement.venueId,
      }));
  }
  if (params.body.removedVenueSuggestionNames !== undefined) {
    result.removedVenueSuggestionNames = [
      ...params.body.removedVenueSuggestionNames,
    ];
  }
  return result;
}

export function mapV1AdminGigCandidateLookupResponse(
  lookup: GigCandidateLookupResult | null,
): V1AdminGigCandidateLookupResponseBody {
  if (lookup === null) {
    return { gigDraft: null };
  }

  return {
    gigDraft: { ...lookup.gigDraft },
    locationHint: { ...lookup.locationHint },
    locationMatch:
      lookup.locationMatch === null ? null : { ...lookup.locationMatch },
  };
}

export function mapV1AdminGigCandidatesListResponse(
  gigCandidates: AdminGigCandidateDetails[],
): V1AdminGigCandidatesListResponseBody {
  return {
    gigCandidates: gigCandidates.map(mapV1AdminGigCandidateResponse),
  };
}

function mapV1AdminGigCandidateGigDraftRequest(
  input: V1AdminGigCandidateGigDraftRequestBody,
): MappedV1AdminGigCandidateGigDraftRequest {
  const title = optionalTrimmedString(input.title);
  if (title !== undefined && title.length > GIG_TITLE_MAX_LENGTH) {
    throw new BadRequestException(
      `title must contain at most ${GIG_TITLE_MAX_LENGTH} characters`,
    );
  }
  const date = optionalYmdToMs(input.date, 'date');
  const endDate = optionalYmdToMs(input.endDate, 'endDate');
  if (date !== undefined && endDate !== undefined && endDate < date) {
    throw new BadRequestException('endDate must be on or after date');
  }
  const ticketsUrl = optionalUrl(input.ticketsUrl, 'ticketsUrl');
  const posterUrl = optionalUrl(input.posterUrl, 'posterUrl');

  const gigDraft: AdminGigCandidateDetails['gigDraft'] = {
    communityIds: [...input.communityIds],
  };
  if (input.venueIds !== undefined) {
    gigDraft.venueIds = [...input.venueIds];
  }
  if (title !== undefined) {
    gigDraft.title = title;
  }
  if (date !== undefined) {
    gigDraft.date = date;
  }
  if (endDate !== undefined) {
    gigDraft.endDate = endDate;
  }
  if (ticketsUrl !== undefined) {
    gigDraft.ticketsUrl = ticketsUrl;
  }

  const result: MappedV1AdminGigCandidateGigDraftRequest = { gigDraft };
  if (posterUrl !== undefined) {
    result.posterUrl = posterUrl;
  }
  return result;
}

function mapV1AdminGigCandidateSourceResponse(
  source: AdminGigCandidateDetails['source'],
): V1AdminGigCandidateSourceResponseBody {
  if (source.type === GigSourceType.User) {
    if (isGigCandidateSourceMessengerUser(source)) {
      const response: V1AdminGigCandidateMessengerUserSourceResponseBody = {
        type: GigSourceType.User,
        isCurrentlyAdmin: source.isCurrentlyAdmin,
        origin: {
          type: GigSourceUserOriginType.Messenger,
          messenger: source.origin.messenger,
        },
      };
      if (source.userId !== undefined) {
        response.userId = source.userId;
      }
      if (source.displayName !== undefined) {
        response.displayName = source.displayName;
      }
      if (source.telegramUsername !== undefined) {
        response.telegramUsername = source.telegramUsername;
      }
      return response;
    }

    const response: V1AdminGigCandidateIdentifiedUserSourceResponseBody = {
      type: GigSourceType.User,
      userId: source.userId,
      isCurrentlyAdmin: source.isCurrentlyAdmin,
      origin: { ...source.origin },
    };
    if (source.displayName !== undefined) {
      response.displayName = source.displayName;
    }
    if (source.telegramUsername !== undefined) {
      response.telegramUsername = source.telegramUsername;
    }
    return response;
  }

  const provider: V1AdminGigCandidateProviderReferenceResponseBody = {
    name: source.provider.name,
    externalEventId: source.provider.externalEventId,
    sourceUrl: source.provider.sourceUrl,
    fetchedAt: source.provider.fetchedAt.toISOString(),
  };
  if (source.provider.externalVersionId !== undefined) {
    provider.externalVersionId = source.provider.externalVersionId;
  }
  if (source.provider.providerUpdatedAt !== undefined) {
    provider.providerUpdatedAt =
      source.provider.providerUpdatedAt.toISOString();
  }
  return { type: GigSourceType.Provider, provider };
}

function mapV1AdminGigCandidatePosterFile(
  posterFile: Express.Multer.File | undefined,
): GigPosterFile | undefined {
  if (!posterFile) {
    return undefined;
  }
  return { buffer: posterFile.buffer, mimetype: posterFile.mimetype };
}

function optionalTrimmedString(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function optionalUrl(
  value: string | undefined,
  field: string,
): string | undefined {
  const trimmed = optionalTrimmedString(value);
  if (trimmed === undefined) {
    return undefined;
  }
  try {
    new URL(trimmed);
  } catch {
    throw new BadRequestException(`${field} must be a valid URL`);
  }
  return trimmed;
}

function optionalYmdToMs(
  value: string | undefined,
  field: string,
): number | undefined {
  const trimmed = optionalTrimmedString(value);
  if (trimmed === undefined) {
    return undefined;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    throw new BadRequestException(`${field} must be in YYYY-MM-DD format`);
  }
  const parsed = new Date(`${trimmed}T00:00:00.000Z`);
  if (
    !Number.isFinite(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== trimmed
  ) {
    throw new BadRequestException(`${field} must be a valid date`);
  }
  return parsed.getTime();
}
