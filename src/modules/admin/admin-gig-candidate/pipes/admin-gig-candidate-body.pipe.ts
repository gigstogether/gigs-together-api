import type { PipeTransform } from '@nestjs/common';
import { BadRequestException, Injectable } from '@nestjs/common';
import { isRecord } from '@shared/utils/is-record';
import { GIG_TITLE_MAX_LENGTH } from '@modules/gig/gig.constants';
import { GIG_CANDIDATE_VENUE_MAX_COUNT } from '@modules/gig-candidate/gig-candidate-venue-suggestions';
import type {
  V1AdminCreateGigCandidateRequestBody,
  V1AdminApproveGigCandidateRequestBody,
  V1AdminGigCandidateGigDraftRequestBody,
  V1AdminGigCandidateLookupRequestBody,
  V1AdminRejectGigCandidateRequestBody,
  V1AdminSendGigCandidateToModerationRequestBody,
  V1AdminUpdateGigCandidateGigDraftRequestBody,
  V1AdminVenueSuggestionReplacementRequestBody,
} from '../types/requests/v1-admin-gig-candidate-requests';

const OPTIONAL_GIG_DRAFT_STRING_FIELDS = [
  'title',
  'date',
  'endDate',
  'ticketsUrl',
  'posterUrl',
] as const;

const GIG_DRAFT_FIELDS = [
  'communityIds',
  'venueIds',
  ...OPTIONAL_GIG_DRAFT_STRING_FIELDS,
] as const;

function parseRecord(value: unknown, field: string): Record<string, unknown> {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) {
      throw new BadRequestException(`${field} must be a JSON object`);
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new BadRequestException(`${field} must be a valid JSON object`);
    }
    if (!isRecord(parsed)) {
      throw new BadRequestException(`${field} must be a JSON object`);
    }
    return parsed;
  }

  if (!isRecord(value)) {
    throw new BadRequestException(`${field} must be an object`);
  }
  return value;
}

function assertOnlyFields(
  value: Record<string, unknown>,
  allowedFields: readonly string[],
  field: string,
): void {
  const unexpectedField = Object.keys(value).find(
    (key) => !allowedFields.includes(key),
  );
  if (unexpectedField !== undefined) {
    throw new BadRequestException(
      `${field} contains unsupported field: ${unexpectedField}`,
    );
  }
}

function readOptionalString(
  value: Record<string, unknown>,
  field: string,
): string | undefined {
  const raw = value[field];
  if (raw === undefined) {
    return undefined;
  }
  if (typeof raw !== 'string') {
    throw new BadRequestException(`${field} must be a string`);
  }
  return raw;
}

function readRequiredStringArray(
  value: Record<string, unknown>,
  field: string,
): string[] {
  const raw = value[field];
  if (!Array.isArray(raw) || raw.some((item) => typeof item !== 'string')) {
    throw new BadRequestException(`${field} must be an array of strings`);
  }
  return raw;
}

function parseGigDraft(value: unknown): V1AdminGigCandidateGigDraftRequestBody {
  const record = parseRecord(value, 'gigDraft');
  assertOnlyFields(record, GIG_DRAFT_FIELDS, 'gigDraft');

  const stringFields = Object.fromEntries(
    OPTIONAL_GIG_DRAFT_STRING_FIELDS.flatMap((field) => {
      const fieldValue = readOptionalString(record, field);
      return fieldValue === undefined ? [] : [[field, fieldValue]];
    }),
  );
  const gigDraft: V1AdminGigCandidateGigDraftRequestBody = {
    ...stringFields,
    communityIds: readRequiredStringArray(record, 'communityIds'),
  };
  if (record.venueIds !== undefined) {
    gigDraft.venueIds = readRequiredStringArray(record, 'venueIds');
  }
  return gigDraft;
}

function parseBody(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new BadRequestException('Body must be an object');
  }
  return value;
}

function parseVenueSuggestionArray(value: unknown, field: string): unknown[] {
  let parsed: unknown = value;
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value);
    } catch (e) {
      throw new BadRequestException(`${field} must be a valid JSON array`, {
        cause: e,
      });
    }
  }
  if (!Array.isArray(parsed) || parsed.length > GIG_CANDIDATE_VENUE_MAX_COUNT) {
    throw new BadRequestException(
      `${field} must be an array of at most ${GIG_CANDIDATE_VENUE_MAX_COUNT} items`,
    );
  }
  return parsed;
}

function parseRemovedVenueSuggestionNames(value: unknown): string[] {
  return parseVenueSuggestionArray(value, 'removedVenueSuggestionNames').map(
    (item) => {
      if (typeof item !== 'string' || item.trim().length === 0) {
        throw new BadRequestException(
          'removedVenueSuggestionNames must contain non-empty strings',
        );
      }
      return item;
    },
  );
}

function parseVenueSuggestionReplacements(
  value: unknown,
): V1AdminVenueSuggestionReplacementRequestBody[] {
  const parsed = parseVenueSuggestionArray(
    value,
    'venueSuggestionReplacements',
  );
  return parsed.map((item: unknown) => {
    if (!isRecord(item))
      throw new BadRequestException(
        'Each venue suggestion replacement must be an object',
      );
    assertOnlyFields(
      item,
      ['suggestedVenueName', 'venueId'],
      'venueSuggestionReplacements',
    );
    const suggestedVenueName = readOptionalString(item, 'suggestedVenueName');
    const venueId = readOptionalString(item, 'venueId');
    if (
      suggestedVenueName === undefined ||
      suggestedVenueName.trim() === '' ||
      venueId === undefined ||
      venueId.trim() === ''
    ) {
      throw new BadRequestException(
        'Each venue suggestion replacement requires suggestedVenueName and venueId',
      );
    }
    return { suggestedVenueName, venueId };
  });
}

function parseExpectedVersion(value: unknown): number {
  const parsed =
    typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (!Number.isInteger(parsed) || Number(parsed) < 0) {
    throw new BadRequestException(
      'expectedVersion must be a non-negative integer',
    );
  }
  return Number(parsed);
}

@Injectable()
export class AdminGigCandidateCreateBodyPipe implements PipeTransform<
  unknown,
  V1AdminCreateGigCandidateRequestBody
> {
  transform(bodyRaw: unknown): V1AdminCreateGigCandidateRequestBody {
    const body = parseBody(bodyRaw);
    assertOnlyFields(body, ['localityId', 'gigDraft'], 'body');
    const parsed: V1AdminCreateGigCandidateRequestBody = {
      gigDraft: parseGigDraft(body.gigDraft),
    };
    const localityId = readOptionalString(body, 'localityId');
    if (localityId !== undefined) {
      parsed.localityId = localityId;
    }
    return parsed;
  }
}

@Injectable()
export class AdminGigCandidateGigDraftUpdateBodyPipe implements PipeTransform<
  unknown,
  V1AdminUpdateGigCandidateGigDraftRequestBody
> {
  transform(bodyRaw: unknown): V1AdminUpdateGigCandidateGigDraftRequestBody {
    const body = parseBody(bodyRaw);
    assertOnlyFields(
      body,
      [
        'expectedVersion',
        'localityId',
        'gigDraft',
        'venueSuggestionReplacements',
        'removedVenueSuggestionNames',
      ],
      'body',
    );
    const parsed: V1AdminUpdateGigCandidateGigDraftRequestBody = {
      expectedVersion: parseExpectedVersion(body.expectedVersion),
      gigDraft: parseGigDraft(body.gigDraft),
    };
    const localityId = readOptionalString(body, 'localityId');
    if (localityId !== undefined) {
      parsed.localityId = localityId;
    }
    if (body.venueSuggestionReplacements !== undefined) {
      parsed.venueSuggestionReplacements = parseVenueSuggestionReplacements(
        body.venueSuggestionReplacements,
      );
    }
    if (body.removedVenueSuggestionNames !== undefined) {
      parsed.removedVenueSuggestionNames = parseRemovedVenueSuggestionNames(
        body.removedVenueSuggestionNames,
      );
    }
    return parsed;
  }
}

@Injectable()
export class AdminGigCandidateRejectBodyPipe implements PipeTransform<
  unknown,
  V1AdminRejectGigCandidateRequestBody
> {
  transform(bodyRaw: unknown): V1AdminRejectGigCandidateRequestBody {
    const body = parseBody(bodyRaw);
    assertOnlyFields(body, ['expectedVersion'], 'body');
    return { expectedVersion: parseExpectedVersion(body.expectedVersion) };
  }
}

@Injectable()
export class AdminGigCandidateApproveBodyPipe implements PipeTransform<
  unknown,
  V1AdminApproveGigCandidateRequestBody
> {
  transform(bodyRaw: unknown): V1AdminApproveGigCandidateRequestBody {
    const body = parseBody(bodyRaw);
    assertOnlyFields(body, ['expectedVersion'], 'body');
    return { expectedVersion: parseExpectedVersion(body.expectedVersion) };
  }
}

@Injectable()
export class AdminGigCandidateSendToModerationBodyPipe implements PipeTransform<
  unknown,
  V1AdminSendGigCandidateToModerationRequestBody
> {
  transform(bodyRaw: unknown): V1AdminSendGigCandidateToModerationRequestBody {
    const body = parseBody(bodyRaw);
    assertOnlyFields(body, ['expectedVersion'], 'body');
    return { expectedVersion: parseExpectedVersion(body.expectedVersion) };
  }
}

@Injectable()
export class AdminGigCandidateLookupBodyPipe implements PipeTransform<
  unknown,
  V1AdminGigCandidateLookupRequestBody
> {
  transform(bodyRaw: unknown): V1AdminGigCandidateLookupRequestBody {
    const body = parseBody(bodyRaw);
    assertOnlyFields(body, ['title', 'location'], 'body');
    const title = readOptionalString(body, 'title')?.trim();
    const location = readOptionalString(body, 'location')?.trim();
    if (!title || title.length > GIG_TITLE_MAX_LENGTH) {
      throw new BadRequestException(
        `title must contain between 1 and ${GIG_TITLE_MAX_LENGTH} characters`,
      );
    }
    if (!location || location.length > 200) {
      throw new BadRequestException(
        'location must contain between 1 and 200 characters',
      );
    }
    return { title, location };
  }
}
