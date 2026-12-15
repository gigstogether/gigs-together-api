import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import type { Model } from 'mongoose';
import { Messenger } from '@shared/types/messenger.enum';
import { PostType } from '@shared/types/post-type.enum';
import { GigCandidateStatus } from '../types/gig-candidate-status.enum';
import { isValidSuggestedVenueNames } from '../gig-candidate-venue-suggestions';
import type { GigCandidate as GigCandidateDomain } from '../types/gig-candidate.types';
import type {
  AppendGigCandidatePostIfAbsentParams,
  CreateGigCandidateParams,
  FindGigCandidatesParams,
  GigCandidateRepository,
  RejectGigCandidateRecordParams,
  SendGigCandidateToModerationRecordParams,
  UpdateGigCandidateGigDraftParams,
  UpdateGigCandidateModerationPostFileIdParams,
} from './gig-candidate.repository';
import {
  ADMIN_GIG_CANDIDATE_LIST_DEFAULT_SORT_ORDER,
  AdminGigCandidateListSortBy,
  AdminGigCandidateListSortOrder,
} from '../gig-candidate-list-sort';
import { GigCandidate } from '../gig-candidate.schema';
import type { GigCandidateDocument } from '../gig-candidate.schema';
import { GigCandidateRepositoryMapper } from './gig-candidate.repository.mapper';
import type { GigCandidateLeanDocument } from './gig-candidate.repository.mapper';

interface ConditionalGigCandidateUpdateParams {
  gigCandidateId: string;
  expectedVersion: number;
}

const GIG_CANDIDATE_LEAN_PROJECTION = {
  _id: 1,
  source: 1,
  localityId: 1,
  suggestedVenueNames: 1,
  gigDraft: 1,
  version: 1,
  status: 1,
  posts: 1,
  gigId: 1,
  approvedAt: 1,
  approvedByUserId: 1,
  rejectedAt: 1,
  rejectedByUserId: 1,
  createdAt: 1,
  updatedAt: 1,
} as const;

@Injectable()
export class MongoGigCandidateRepository implements GigCandidateRepository {
  private static readonly MAX_LIST_LIMIT = 100;

  constructor(
    @InjectModel(GigCandidate.name)
    private readonly gigCandidateModel: Model<GigCandidateDocument>,
  ) {}

  createId(): string {
    return new Types.ObjectId().toString();
  }

  async createGigCandidate(
    params: CreateGigCandidateParams,
  ): Promise<GigCandidateDomain> {
    if (!Types.ObjectId.isValid(params.gigCandidateId)) {
      throw new Error(`Invalid GigCandidate id: ${params.gigCandidateId}`);
    }
    if (
      params.localityId !== undefined &&
      params.gigDraft.venueIds !== undefined
    ) {
      throw new Error(
        'GigCandidate must not store localityId and gigDraft.venueIds together.',
      );
    }

    const record: Record<string, unknown> = {
      _id: new Types.ObjectId(params.gigCandidateId),
      source: GigCandidateRepositoryMapper.toStoredSource(params.source),
      gigDraft: GigCandidateRepositoryMapper.toStoredGigDraft(params.gigDraft),
      version: 0,
      status: params.status,
      posts: [],
    };
    if (params.localityId !== undefined) {
      if (!Types.ObjectId.isValid(params.localityId)) {
        throw new Error(
          `Invalid GigCandidate locality id: ${params.localityId}`,
        );
      }
      record.localityId = new Types.ObjectId(params.localityId);
    }

    if (params.suggestedVenueNames !== undefined) {
      if (!isValidSuggestedVenueNames(params.suggestedVenueNames)) {
        throw new Error('Invalid GigCandidate suggestedVenueNames');
      }
      record.suggestedVenueNames = [...params.suggestedVenueNames];
    }

    const created = await this.gigCandidateModel.create(record);

    return GigCandidateRepositoryMapper.toGigCandidate(
      created.toObject<GigCandidateLeanDocument>(),
    );
  }

  async updateGigCandidateGigDraft(
    params: UpdateGigCandidateGigDraftParams,
  ): Promise<GigCandidateDomain | null> {
    if (
      !Types.ObjectId.isValid(params.gigCandidateId) ||
      !Number.isInteger(params.expectedVersion) ||
      params.expectedVersion < 0
    ) {
      return null;
    }
    if (
      params.localityId !== undefined &&
      params.gigDraft.venueIds !== undefined
    ) {
      throw new Error(
        'GigCandidate must not store localityId and gigDraft.venueIds together.',
      );
    }
    const set: Record<string, unknown> = {
      gigDraft: GigCandidateRepositoryMapper.toStoredGigDraft(params.gigDraft),
    };
    const unset: Record<string, 1> = {};
    if (params.suggestedVenueNames !== undefined) {
      if (params.suggestedVenueNames.length === 0) {
        unset.suggestedVenueNames = 1;
      } else {
        if (!isValidSuggestedVenueNames(params.suggestedVenueNames)) {
          throw new Error('Invalid GigCandidate suggestedVenueNames');
        }
        set.suggestedVenueNames = [...params.suggestedVenueNames];
      }
    }
    if (params.localityId === undefined) {
      unset.localityId = 1;
    } else {
      if (!Types.ObjectId.isValid(params.localityId)) {
        return null;
      }
      set.localityId = new Types.ObjectId(params.localityId);
    }
    const update: Record<string, unknown> = {
      $set: set,
      $inc: { version: 1 },
    };
    if (Object.keys(unset).length > 0) {
      update.$unset = unset;
    }

    const updated = await this.gigCandidateModel
      .findOneAndUpdate(
        {
          _id: new Types.ObjectId(params.gigCandidateId),
          status: GigCandidateStatus.Reviewing,
          version: params.expectedVersion,
        },
        update,
        { returnDocument: 'after', runValidators: true },
      )
      .select(GIG_CANDIDATE_LEAN_PROJECTION)
      .lean<GigCandidateLeanDocument>()
      .exec();

    return updated
      ? GigCandidateRepositoryMapper.toGigCandidate(updated)
      : null;
  }

  async sendGigCandidateToModeration(
    params: SendGigCandidateToModerationRecordParams,
  ): Promise<GigCandidateDomain | null> {
    if (!this.isValidConditionalUpdate(params)) {
      return null;
    }

    const set: Record<string, unknown> = {
      status: GigCandidateStatus.Reviewing,
    };
    if (params.poster !== undefined) {
      set['gigDraft.poster'] = params.poster;
    }

    const updated = await this.gigCandidateModel
      .findOneAndUpdate(
        {
          _id: new Types.ObjectId(params.gigCandidateId),
          status: GigCandidateStatus.New,
          version: params.expectedVersion,
        },
        {
          $set: set,
          $inc: { version: 1 },
        },
        { returnDocument: 'after', runValidators: true },
      )
      .select(GIG_CANDIDATE_LEAN_PROJECTION)
      .lean<GigCandidateLeanDocument>()
      .exec();

    return updated
      ? GigCandidateRepositoryMapper.toGigCandidate(updated)
      : null;
  }

  async rejectGigCandidate(
    params: RejectGigCandidateRecordParams,
  ): Promise<GigCandidateDomain | null> {
    if (
      !this.isValidConditionalUpdate(params) ||
      !Types.ObjectId.isValid(params.rejectedByUserId) ||
      Number.isNaN(params.rejectedAt.getTime())
    ) {
      return null;
    }

    const updated = await this.gigCandidateModel
      .findOneAndUpdate(
        {
          _id: new Types.ObjectId(params.gigCandidateId),
          status: {
            $in: [GigCandidateStatus.New, GigCandidateStatus.Reviewing],
          },
          version: params.expectedVersion,
        },
        {
          $set: {
            status: GigCandidateStatus.Rejected,
            rejectedAt: params.rejectedAt,
            rejectedByUserId: new Types.ObjectId(params.rejectedByUserId),
          },
          $inc: { version: 1 },
        },
        { returnDocument: 'after', runValidators: true },
      )
      .select(GIG_CANDIDATE_LEAN_PROJECTION)
      .lean<GigCandidateLeanDocument>()
      .exec();

    return updated
      ? GigCandidateRepositoryMapper.toGigCandidate(updated)
      : null;
  }

  async findById(gigCandidateId: string): Promise<GigCandidateDomain | null> {
    if (!Types.ObjectId.isValid(gigCandidateId)) {
      return null;
    }

    const doc = await this.gigCandidateModel
      .findById(gigCandidateId, GIG_CANDIDATE_LEAN_PROJECTION)
      .lean<GigCandidateLeanDocument>()
      .exec();

    return doc ? GigCandidateRepositoryMapper.toGigCandidate(doc) : null;
  }

  async findMany(
    params: FindGigCandidatesParams,
  ): Promise<GigCandidateDomain[]> {
    const limit = Math.min(
      Math.max(1, params.limit),
      MongoGigCandidateRepository.MAX_LIST_LIMIT,
    );
    const sortOrder =
      params.sortOrder ?? ADMIN_GIG_CANDIDATE_LIST_DEFAULT_SORT_ORDER;
    const sortDirection: 1 | -1 =
      sortOrder === AdminGigCandidateListSortOrder.Asc ? 1 : -1;
    const sort: Record<string, 1 | -1> =
      params.sortBy === AdminGigCandidateListSortBy.EventDate
        ? { 'gigDraft.date': sortDirection, _id: sortDirection }
        : { createdAt: sortDirection, _id: sortDirection };

    const docs = await this.gigCandidateModel
      .find({ status: params.status }, GIG_CANDIDATE_LEAN_PROJECTION)
      .sort(sort)
      .limit(limit)
      .lean<GigCandidateLeanDocument[]>()
      .exec();

    return docs.map((doc) => GigCandidateRepositoryMapper.toGigCandidate(doc));
  }

  async appendGigCandidatePostIfAbsent(
    params: AppendGigCandidatePostIfAbsentParams,
  ): Promise<GigCandidateDomain | null> {
    if (
      !Types.ObjectId.isValid(params.gigCandidateId) ||
      !Number.isInteger(params.expectedVersion) ||
      params.expectedVersion < 0
    ) {
      return null;
    }

    const updated = await this.gigCandidateModel
      .findOneAndUpdate(
        {
          _id: new Types.ObjectId(params.gigCandidateId),
          version: params.expectedVersion,
          posts: {
            $not: {
              $elemMatch: {
                to: params.post.to,
                type: params.post.type,
              },
            },
          },
        },
        {
          $push: { posts: params.post },
          $inc: { version: 1 },
        },
        { returnDocument: 'after', runValidators: true },
      )
      .select(GIG_CANDIDATE_LEAN_PROJECTION)
      .lean<GigCandidateLeanDocument>()
      .exec();

    return updated
      ? GigCandidateRepositoryMapper.toGigCandidate(updated)
      : null;
  }

  async updateGigCandidateModerationPostFileId(
    params: UpdateGigCandidateModerationPostFileIdParams,
  ): Promise<GigCandidateDomain | null> {
    if (
      !Types.ObjectId.isValid(params.gigCandidateId) ||
      !Number.isInteger(params.expectedVersion) ||
      params.expectedVersion < 0 ||
      params.fileId.trim() === ''
    ) {
      return null;
    }

    const updated = await this.gigCandidateModel
      .findOneAndUpdate(
        {
          _id: new Types.ObjectId(params.gigCandidateId),
          status: GigCandidateStatus.Reviewing,
          version: params.expectedVersion,
          posts: {
            $elemMatch: {
              to: Messenger.Telegram,
              type: PostType.Moderation,
              id: params.messageId,
              chatId: params.chatId,
            },
          },
        },
        {
          // fileId is Telegram transport metadata. Keeping the version stable preserves the
          // expectedVersion already embedded in the edited moderation post controls.
          $set: { 'posts.$.fileId': params.fileId },
        },
        { returnDocument: 'after', runValidators: true },
      )
      .select(GIG_CANDIDATE_LEAN_PROJECTION)
      .lean<GigCandidateLeanDocument>()
      .exec();

    return updated
      ? GigCandidateRepositoryMapper.toGigCandidate(updated)
      : null;
  }

  private isValidConditionalUpdate(
    params: ConditionalGigCandidateUpdateParams,
  ): boolean {
    return (
      Types.ObjectId.isValid(params.gigCandidateId) &&
      Number.isInteger(params.expectedVersion) &&
      params.expectedVersion >= 0
    );
  }
}
