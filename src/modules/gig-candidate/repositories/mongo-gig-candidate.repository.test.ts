import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import type { TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { Messenger } from '@shared/types/messenger.enum';
import { PostType } from '@shared/types/post-type.enum';
import { GigSourceType } from '../../gig/types/gig-source-type.enum';
import { GigSourceUserOriginType } from '../../gig/types/gig-source-user-origin-type.enum';
import { GigCandidateStatus } from '../types/gig-candidate-status.enum';
import type {
  GigCandidatePost,
  GigCandidateSourceUser,
} from '../types/gig-candidate.types';
import { GigCandidate } from '../gig-candidate.schema';
import {
  AdminGigCandidateListSortBy,
  AdminGigCandidateListSortOrder,
} from '../gig-candidate-list-sort';
import { MongoGigCandidateRepository } from './mongo-gig-candidate.repository';

describe('MongoGigCandidateRepository', () => {
  let repository: MongoGigCandidateRepository;

  const createMock = vi.fn();
  const findByIdMock = vi.fn();
  const findMock = vi.fn();
  const findOneAndUpdateMock = vi.fn();

  beforeEach(async () => {
    createMock.mockReset();
    findByIdMock.mockReset();
    findMock.mockReset();
    findOneAndUpdateMock.mockReset();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MongoGigCandidateRepository,
        {
          provide: getModelToken(GigCandidate.name),
          useValue: {
            create: createMock,
            findById: findByIdMock,
            find: findMock,
            findOneAndUpdate: findOneAndUpdateMock,
          },
        },
      ],
    }).compile();

    repository = module.get(MongoGigCandidateRepository);
  });

  describe('createId', () => {
    it('should return a valid ObjectId string', () => {
      expect(Types.ObjectId.isValid(repository.createId())).toBe(true);
    });
  });

  describe('createGigCandidate', () => {
    it('should persist suggestions outside the draft when the user submits custom venues', async () => {
      const gigCandidateId = '507f1f77bcf86cd799439099';
      const source = {
        type: GigSourceType.User,
        userId: '507f1f77bcf86cd799439088',
        origin: { type: GigSourceUserOriginType.Form },
      } satisfies GigCandidateSourceUser;
      createMock.mockImplementation((record: Record<string, unknown>) =>
        Promise.resolve({
          toObject: () => ({
            ...record,
            createdAt: new Date('2026-01-01'),
            updatedAt: new Date('2026-01-01'),
          }),
        }),
      );

      const gigCandidate = await repository.createGigCandidate({
        gigCandidateId,
        source,
        status: GigCandidateStatus.New,
        localityId: '507f1f77bcf86cd799439012',
        gigDraft: { communityIds: ['507f1f77bcf86cd799439011'] },
        suggestedVenueNames: ['Sala Nueva'],
      });

      expect(createMock).toHaveBeenCalledWith(
        expect.objectContaining({ suggestedVenueNames: ['Sala Nueva'] }),
      );
      expect(gigCandidate.suggestedVenueNames).toEqual(['Sala Nueva']);
      expect(gigCandidate.gigDraft).not.toHaveProperty('suggestedVenueNames');
    });

    it('should persist the target shape with immutable source and version zero', async () => {
      const gigCandidateId = '507f1f77bcf86cd799439099';
      const localityId = '507f1f77bcf86cd799439012';
      const source = {
        type: GigSourceType.User,
        userId: '507f1f77bcf86cd799439088',
        origin: { type: GigSourceUserOriginType.Form },
      } satisfies GigCandidateSourceUser;
      const createdAt = new Date('2026-01-01T00:00:00.000Z');
      const updatedAt = new Date('2026-01-02T00:00:00.000Z');
      createMock.mockResolvedValue({
        toObject: vi.fn().mockReturnValue({
          _id: gigCandidateId,
          source,
          localityId: new Types.ObjectId(localityId),
          gigDraft: {
            communityIds: [new Types.ObjectId('507f1f77bcf86cd799439011')],
          },
          version: 0,
          status: GigCandidateStatus.New,
          posts: [],
          createdAt,
          updatedAt,
        }),
      });

      const result = await repository.createGigCandidate({
        gigCandidateId,
        source,
        localityId,
        gigDraft: { communityIds: ['507f1f77bcf86cd799439011'] },
        status: GigCandidateStatus.New,
      });

      expect(result).toEqual(
        expect.objectContaining({
          id: gigCandidateId,
          source,
          localityId,
          gigDraft: { communityIds: ['507f1f77bcf86cd799439011'] },
          version: 0,
        }),
      );
      expect(createMock).toHaveBeenCalledWith({
        _id: expect.any(Types.ObjectId),
        source: {
          ...source,
          userId: expect.any(Types.ObjectId),
        },
        localityId: new Types.ObjectId(localityId),
        gigDraft: {
          communityIds: [new Types.ObjectId('507f1f77bcf86cd799439011')],
        },
        version: 0,
        status: GigCandidateStatus.New,
        posts: [],
      });
      expect(findByIdMock).not.toHaveBeenCalled();
    });

    it('should reject simultaneous Locality and Venue assignments before writing', async () => {
      await expect(
        repository.createGigCandidate({
          gigCandidateId: '507f1f77bcf86cd799439099',
          source: {
            type: GigSourceType.User,
            userId: '507f1f77bcf86cd799439088',
            origin: { type: GigSourceUserOriginType.Form },
          },
          localityId: '507f1f77bcf86cd799439012',
          gigDraft: {
            communityIds: ['507f1f77bcf86cd799439011'],
            venueIds: ['507f1f77bcf86cd799439013'],
          },
          status: GigCandidateStatus.New,
        }),
      ).rejects.toThrow(/must not store localityId and gigDraft\.venueIds/);
      expect(createMock).not.toHaveBeenCalled();
    });
  });

  describe('updateGigCandidateGigDraft', () => {
    it.each([{ names: ['Other Hall'] }, { names: [] }])(
      'should update the draft and suggestions in one versioned write when remaining names are $names',
      async ({ names }) => {
        findOneAndUpdateMock.mockReturnValue(updateQueryResult(null));
        const venueId = '507f1f77bcf86cd799439013';

        await repository.updateGigCandidateGigDraft({
          gigCandidateId: '507f1f77bcf86cd799439099',
          expectedVersion: 4,
          gigDraft: {
            communityIds: ['507f1f77bcf86cd799439011'],
            venueIds: [venueId],
          },
          suggestedVenueNames: names,
        });

        const set: Record<string, unknown> = {
          gigDraft: {
            communityIds: [new Types.ObjectId('507f1f77bcf86cd799439011')],
            venueIds: [new Types.ObjectId(venueId)],
          },
        };
        const unset: Record<string, 1> = { localityId: 1 };
        if (names.length === 0) unset.suggestedVenueNames = 1;
        else set.suggestedVenueNames = names;
        expect(findOneAndUpdateMock).toHaveBeenCalledExactlyOnceWith(
          {
            _id: new Types.ObjectId('507f1f77bcf86cd799439099'),
            status: GigCandidateStatus.Reviewing,
            version: 4,
          },
          { $set: set, $unset: unset, $inc: { version: 1 } },
          { returnDocument: 'after', runValidators: true },
        );
      },
    );

    it('should update only Reviewing gigDraft at expected version and increment version', async () => {
      const gigCandidateId = '507f1f77bcf86cd799439099';
      const source = {
        type: GigSourceType.User,
        userId: '507f1f77bcf86cd799439088',
        origin: { type: GigSourceUserOriginType.Admin },
      } satisfies GigCandidateSourceUser;
      findOneAndUpdateMock.mockReturnValue(
        updateQueryResult({
          _id: gigCandidateId,
          source,
          gigDraft: {
            communityIds: [new Types.ObjectId('507f1f77bcf86cd799439011')],
            title: 'Updated title',
          },
          version: 2,
          status: GigCandidateStatus.Reviewing,
          posts: [],
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
          updatedAt: new Date('2026-01-02T00:00:00.000Z'),
        }),
      );

      const result = await repository.updateGigCandidateGigDraft({
        gigCandidateId,
        expectedVersion: 1,
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          title: 'Updated title',
        },
      });

      expect(result?.version).toBe(2);
      expect(findOneAndUpdateMock).toHaveBeenCalledWith(
        {
          _id: expect.any(Types.ObjectId),
          status: GigCandidateStatus.Reviewing,
          version: 1,
        },
        {
          $set: {
            gigDraft: {
              communityIds: [new Types.ObjectId('507f1f77bcf86cd799439011')],
              title: 'Updated title',
            },
          },
          $unset: { localityId: 1 },
          $inc: { version: 1 },
        },
        { returnDocument: 'after', runValidators: true },
      );
    });

    it('should replace a Venue assignment with a direct Locality assignment', async () => {
      const gigCandidateId = '507f1f77bcf86cd799439099';
      const localityId = '507f1f77bcf86cd799439012';
      findOneAndUpdateMock.mockReturnValue(
        updateQueryResult({
          _id: gigCandidateId,
          source: {
            type: GigSourceType.User,
            userId: '507f1f77bcf86cd799439088',
            origin: { type: GigSourceUserOriginType.Admin },
          },
          localityId: new Types.ObjectId(localityId),
          gigDraft: {
            communityIds: [new Types.ObjectId('507f1f77bcf86cd799439011')],
          },
          version: 2,
          status: GigCandidateStatus.Reviewing,
          posts: [],
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
          updatedAt: new Date('2026-01-02T00:00:00.000Z'),
        }),
      );

      const result = await repository.updateGigCandidateGigDraft({
        gigCandidateId,
        expectedVersion: 1,
        localityId,
        gigDraft: { communityIds: ['507f1f77bcf86cd799439011'] },
      });

      expect(result?.localityId).toBe(localityId);
      expect(findOneAndUpdateMock).toHaveBeenCalledWith(
        expect.objectContaining({ version: 1 }),
        {
          $set: {
            gigDraft: {
              communityIds: [new Types.ObjectId('507f1f77bcf86cd799439011')],
            },
            localityId: new Types.ObjectId(localityId),
          },
          $inc: { version: 1 },
        },
        { returnDocument: 'after', runValidators: true },
      );
    });

    it('should reject simultaneous Locality and Venue assignments before updating', async () => {
      await expect(
        repository.updateGigCandidateGigDraft({
          gigCandidateId: '507f1f77bcf86cd799439099',
          expectedVersion: 1,
          localityId: '507f1f77bcf86cd799439012',
          gigDraft: {
            communityIds: ['507f1f77bcf86cd799439011'],
            venueIds: ['507f1f77bcf86cd799439013'],
          },
        }),
      ).rejects.toThrow(/must not store localityId and gigDraft\.venueIds/);
      expect(findOneAndUpdateMock).not.toHaveBeenCalled();
    });

    it('should return null without writing when expected version is invalid', async () => {
      const result = await repository.updateGigCandidateGigDraft({
        gigCandidateId: '507f1f77bcf86cd799439099',
        expectedVersion: -1,
        gigDraft: { communityIds: ['507f1f77bcf86cd799439011'] },
      });

      expect(result).toBeNull();
      expect(findOneAndUpdateMock).not.toHaveBeenCalled();
    });
  });

  describe('sendGigCandidateToModeration', () => {
    it('should conditionally transition only New status and increment version', async () => {
      const gigCandidateId = '507f1f77bcf86cd799439099';
      const poster = { bucketPath: 'gigs/default.jpg' };
      findOneAndUpdateMock.mockReturnValue(
        updateQueryResult({
          _id: gigCandidateId,
          source: {
            type: GigSourceType.User,
            userId: '507f1f77bcf86cd799439088',
            origin: { type: GigSourceUserOriginType.Form },
          },
          gigDraft: {
            communityIds: [new Types.ObjectId('507f1f77bcf86cd799439011')],
            poster,
          },
          version: 1,
          status: GigCandidateStatus.Reviewing,
          posts: [],
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
          updatedAt: new Date('2026-01-02T00:00:00.000Z'),
        }),
      );

      const result = await repository.sendGigCandidateToModeration({
        gigCandidateId,
        expectedVersion: 0,
        poster,
      });

      expect(result?.status).toBe(GigCandidateStatus.Reviewing);
      expect(findOneAndUpdateMock).toHaveBeenCalledWith(
        {
          _id: expect.any(Types.ObjectId),
          status: GigCandidateStatus.New,
          version: 0,
        },
        {
          $set: {
            status: GigCandidateStatus.Reviewing,
            'gigDraft.poster': poster,
          },
          $inc: { version: 1 },
        },
        { returnDocument: 'after', runValidators: true },
      );
    });

    it('should transition without storing a poster when none is provided', async () => {
      const gigCandidateId = '507f1f77bcf86cd799439099';
      findOneAndUpdateMock.mockReturnValue(
        updateQueryResult({
          _id: gigCandidateId,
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
          gigDraft: {
            communityIds: [new Types.ObjectId('507f1f77bcf86cd799439011')],
          },
          version: 1,
          status: GigCandidateStatus.Reviewing,
          posts: [],
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
          updatedAt: new Date('2026-01-02T00:00:00.000Z'),
        }),
      );

      const result = await repository.sendGigCandidateToModeration({
        gigCandidateId,
        expectedVersion: 0,
      });

      expect(result?.status).toBe(GigCandidateStatus.Reviewing);
      expect(findOneAndUpdateMock).toHaveBeenCalledWith(
        {
          _id: expect.any(Types.ObjectId),
          status: GigCandidateStatus.New,
          version: 0,
        },
        {
          $set: { status: GigCandidateStatus.Reviewing },
          $inc: { version: 1 },
        },
        { returnDocument: 'after', runValidators: true },
      );
    });
  });

  describe('rejectGigCandidate', () => {
    it('should conditionally reject New or Reviewing with audit fields', async () => {
      const gigCandidateId = '507f1f77bcf86cd799439099';
      const rejectedByUserId = '507f1f77bcf86cd799439077';
      const rejectedAt = new Date('2026-08-24T12:00:00.000Z');
      findOneAndUpdateMock.mockReturnValue(
        updateQueryResult({
          _id: gigCandidateId,
          source: {
            type: GigSourceType.User,
            userId: '507f1f77bcf86cd799439088',
            origin: { type: GigSourceUserOriginType.Form },
          },
          gigDraft: {
            communityIds: [new Types.ObjectId('507f1f77bcf86cd799439011')],
          },
          version: 1,
          status: GigCandidateStatus.Rejected,
          posts: [],
          rejectedAt,
          rejectedByUserId,
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
          updatedAt: new Date('2026-01-02T00:00:00.000Z'),
        }),
      );

      const result = await repository.rejectGigCandidate({
        gigCandidateId,
        expectedVersion: 0,
        rejectedAt,
        rejectedByUserId,
      });

      expect(result).toEqual(
        expect.objectContaining({
          status: GigCandidateStatus.Rejected,
          version: 1,
          rejectedAt,
          rejectedByUserId,
        }),
      );
      expect(findOneAndUpdateMock).toHaveBeenCalledWith(
        {
          _id: expect.any(Types.ObjectId),
          status: {
            $in: [GigCandidateStatus.New, GigCandidateStatus.Reviewing],
          },
          version: 0,
        },
        {
          $set: {
            status: GigCandidateStatus.Rejected,
            rejectedAt,
            rejectedByUserId: expect.any(Types.ObjectId),
          },
          $inc: { version: 1 },
        },
        { returnDocument: 'after', runValidators: true },
      );
    });

    it('should return null without writing when reviewer id is invalid', async () => {
      const result = await repository.rejectGigCandidate({
        gigCandidateId: '507f1f77bcf86cd799439099',
        expectedVersion: 0,
        rejectedAt: new Date('2026-08-24T12:00:00.000Z'),
        rejectedByUserId: 'invalid-user-id',
      });

      expect(result).toBeNull();
      expect(findOneAndUpdateMock).not.toHaveBeenCalled();
    });
  });

  describe('findById', () => {
    it('should return null when gigCandidateId is invalid', async () => {
      await expect(repository.findById('not-an-id')).resolves.toBeNull();
      expect(findByIdMock).not.toHaveBeenCalled();
    });

    it('should map the target document when found', async () => {
      const gigCandidateId = '507f1f77bcf86cd799439099';
      findByIdMock.mockReturnValue({
        lean: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue({
            _id: gigCandidateId,
            source: {
              type: GigSourceType.User,
              userId: '507f1f77bcf86cd799439088',
              origin: { type: GigSourceUserOriginType.Form },
            },
            gigDraft: {
              communityIds: [new Types.ObjectId('507f1f77bcf86cd799439011')],
              title: 'Band',
            },
            version: 0,
            status: GigCandidateStatus.New,
            posts: [],
            createdAt: new Date('2026-01-01T00:00:00.000Z'),
            updatedAt: new Date('2026-01-02T00:00:00.000Z'),
          }),
        }),
      });

      await expect(repository.findById(gigCandidateId)).resolves.toEqual(
        expect.objectContaining({
          id: gigCandidateId,
          status: GigCandidateStatus.New,
          gigDraft: {
            communityIds: ['507f1f77bcf86cd799439011'],
            title: 'Band',
          },
        }),
      );
    });
  });

  describe('findMany', () => {
    it('should filter by status and sort by gigDraft event date', async () => {
      const sortMock = vi.fn();
      const limitMock = vi.fn();
      const leanMock = vi.fn();
      findMock.mockReturnValue({ sort: sortMock });
      sortMock.mockReturnValue({ limit: limitMock });
      limitMock.mockReturnValue({ lean: leanMock });
      leanMock.mockReturnValue({ exec: vi.fn().mockResolvedValue([]) });

      await repository.findMany({
        status: GigCandidateStatus.New,
        limit: 20,
        sortBy: AdminGigCandidateListSortBy.EventDate,
        sortOrder: AdminGigCandidateListSortOrder.Asc,
      });

      expect(findMock).toHaveBeenCalledWith(
        { status: GigCandidateStatus.New },
        expect.objectContaining({ gigDraft: 1, status: 1 }),
      );
      expect(sortMock).toHaveBeenCalledWith({
        'gigDraft.date': 1,
        _id: 1,
      });
      expect(limitMock).toHaveBeenCalledWith(20);
    });
  });

  describe('appendGigCandidatePostIfAbsent', () => {
    it('should conditionally append one post purpose and increment version', async () => {
      const gigCandidateId = '507f1f77bcf86cd799439099';
      const post = {
        to: Messenger.Telegram,
        type: PostType.Intake,
        date: 1,
        id: 2,
        chatId: 3,
      } satisfies GigCandidatePost;
      findOneAndUpdateMock.mockReturnValue(
        updateQueryResult({
          _id: gigCandidateId,
          source: {
            type: GigSourceType.User,
            userId: '507f1f77bcf86cd799439088',
            origin: { type: GigSourceUserOriginType.Form },
          },
          gigDraft: {
            communityIds: [new Types.ObjectId('507f1f77bcf86cd799439011')],
          },
          version: 1,
          status: GigCandidateStatus.New,
          posts: [post],
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
          updatedAt: new Date('2026-01-02T00:00:00.000Z'),
        }),
      );

      const result = await repository.appendGigCandidatePostIfAbsent({
        gigCandidateId,
        expectedVersion: 0,
        post,
      });

      expect(result?.version).toBe(1);
      expect(findOneAndUpdateMock).toHaveBeenCalledWith(
        {
          _id: expect.any(Types.ObjectId),
          version: 0,
          posts: {
            $not: {
              $elemMatch: {
                to: Messenger.Telegram,
                type: PostType.Intake,
              },
            },
          },
        },
        { $push: { posts: post }, $inc: { version: 1 } },
        { returnDocument: 'after', runValidators: true },
      );
    });
  });

  describe('updateGigCandidateModerationPostFileId', () => {
    it('should atomically update the matching post without changing version', async () => {
      const gigCandidateId = '507f1f77bcf86cd799439099';
      const post = {
        to: Messenger.Telegram,
        type: PostType.Moderation,
        date: 1,
        id: 50,
        chatId: -200,
        fileId: 'new-file-id',
      } satisfies GigCandidatePost;
      findOneAndUpdateMock.mockReturnValue(
        updateQueryResult({
          _id: gigCandidateId,
          source: {
            type: GigSourceType.User,
            userId: '507f1f77bcf86cd799439088',
            origin: { type: GigSourceUserOriginType.Form },
          },
          gigDraft: {
            communityIds: [new Types.ObjectId('507f1f77bcf86cd799439011')],
          },
          version: 4,
          status: GigCandidateStatus.Reviewing,
          posts: [post],
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
          updatedAt: new Date('2026-01-02T00:00:00.000Z'),
        }),
      );

      const result = await repository.updateGigCandidateModerationPostFileId({
        gigCandidateId,
        expectedVersion: 4,
        messageId: 50,
        chatId: -200,
        fileId: 'new-file-id',
      });

      expect(result?.version).toBe(4);
      expect(result?.posts[0]?.fileId).toBe('new-file-id');
      expect(findOneAndUpdateMock).toHaveBeenCalledWith(
        {
          _id: expect.any(Types.ObjectId),
          status: GigCandidateStatus.Reviewing,
          version: 4,
          posts: {
            $elemMatch: {
              to: Messenger.Telegram,
              type: PostType.Moderation,
              id: 50,
              chatId: -200,
            },
          },
        },
        { $set: { 'posts.$.fileId': 'new-file-id' } },
        { returnDocument: 'after', runValidators: true },
      );
    });

    it('should reject an empty fileId without writing', async () => {
      await expect(
        repository.updateGigCandidateModerationPostFileId({
          gigCandidateId: '507f1f77bcf86cd799439099',
          expectedVersion: 4,
          messageId: 50,
          chatId: -200,
          fileId: ' ',
        }),
      ).resolves.toBeNull();
      expect(findOneAndUpdateMock).not.toHaveBeenCalled();
    });
  });
});

function updateQueryResult(value: unknown) {
  return {
    select: vi.fn().mockReturnValue({
      lean: vi.fn().mockReturnValue({
        exec: vi.fn().mockResolvedValue(value),
      }),
    }),
  };
}
