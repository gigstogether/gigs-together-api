import { Injectable } from '@nestjs/common';

import { BucketService } from '@modules/bucket/bucket.service';
import { Messenger } from '@shared/types/messenger.enum';
import { GigCandidateService } from '@modules/gig-candidate/gig-candidate.service';
import type { GigCandidate } from '@modules/gig-candidate/types/gig-candidate.types';
import { GigService } from '@modules/gig/gig.service';
import type { PlainGig } from '@modules/gig/types/gig.types';
import { GigSourceType } from '@modules/gig/types/gig-source-type.enum';
import { isGigCandidateSourceMessengerUser } from '@modules/gig-candidate/gig-candidate-source.guards';
import { PostType } from '@shared/types/post-type.enum';
import { TelegramComposerService } from '@modules/telegram/telegram-composer.service';
import { UserService } from '@modules/user/user.service';
import type { User } from '@modules/user/types/user.types';
import type { GigCandidateLocation } from '@modules/gig-candidate/types/gig-candidate.types';
import { getUserSourceProfile } from '../admin-shared/admin-user-source-profile';
import type {
  AdminGigCandidateDetails,
  AdminGigCandidateOriginalMessage,
  GigCandidateSourceForAdminView,
  GetAdminGigCandidatesParams,
} from './admin-gig-candidate.types';

@Injectable()
export class AdminGigCandidateService {
  constructor(
    private readonly gigCandidateService: GigCandidateService,
    private readonly gigService: GigService,
    private readonly telegramComposer: TelegramComposerService,
    private readonly userService: UserService,
    private readonly bucketService: BucketService,
  ) {}

  async getList(
    params: GetAdminGigCandidatesParams,
  ): Promise<AdminGigCandidateDetails[]> {
    const gigCandidates = await this.gigCandidateService.findMany(params);
    const [activeSourceUsersById, linkedGigsById, locationsByCandidateId] =
      await Promise.all([
        this.getActiveSourceUsersById(gigCandidates),
        this.getLinkedGigsById(gigCandidates),
        this.gigCandidateService.getLocationsByCandidateId(gigCandidates),
      ]);
    return gigCandidates.map((gigCandidate) =>
      this.buildGigCandidateDetails(
        gigCandidate,
        activeSourceUsersById,
        gigCandidate.gigId ? linkedGigsById.get(gigCandidate.gigId) : undefined,
        locationsByCandidateId.get(gigCandidate.id),
      ),
    );
  }

  async getById(gigCandidateId: string): Promise<AdminGigCandidateDetails> {
    const gigCandidate =
      await this.gigCandidateService.getByIdOrThrow(gigCandidateId);
    return this.getGigCandidateDetails(gigCandidate);
  }

  async getGigCandidateDetails(
    gigCandidate: GigCandidate,
  ): Promise<AdminGigCandidateDetails> {
    const [activeSourceUsersById, linkedGig, location] = await Promise.all([
      this.getActiveSourceUsersById([gigCandidate]),
      gigCandidate.gigId
        ? this.gigService.getGigById(gigCandidate.gigId)
        : Promise.resolve(undefined),
      this.gigCandidateService.getLocation(gigCandidate),
    ]);
    return this.buildGigCandidateDetails(
      gigCandidate,
      activeSourceUsersById,
      linkedGig,
      location,
    );
  }

  private buildGigCandidateDetails(
    gigCandidate: GigCandidate,
    activeSourceUsersById: ReadonlyMap<string, User>,
    linkedGig: PlainGig | undefined,
    location: GigCandidateLocation | undefined,
  ): AdminGigCandidateDetails {
    const intakePost = gigCandidate.posts.find(
      (post) => post.to === Messenger.Telegram && post.type === PostType.Intake,
    );
    const gigCandidateModerationPost = gigCandidate.posts.find(
      (post) =>
        post.to === Messenger.Telegram && post.type === PostType.Moderation,
    );
    const linkedGigModerationPost = linkedGig?.posts.find(
      (post) =>
        post.to === Messenger.Telegram && post.type === PostType.Moderation,
    );
    const moderationPost =
      gigCandidateModerationPost ?? linkedGigModerationPost;
    const intakePostUrl = intakePost
      ? this.telegramComposer.buildPostUrl({
          chatId: intakePost.chatId,
          messageId: intakePost.id,
        })
      : undefined;
    const moderationPostUrl = moderationPost
      ? this.telegramComposer.buildPostUrl({
          chatId: moderationPost.chatId,
          messageId: moderationPost.id,
        })
      : undefined;
    const source = this.resolveSource(gigCandidate, activeSourceUsersById);
    const originalMessage = this.getOriginalMessage(gigCandidate);

    const details: AdminGigCandidateDetails = {
      id: gigCandidate.id,
      source,
      gigDraft: gigCandidate.gigDraft,
      version: gigCandidate.version,
      posterUrl: this.gigService.resolveGigPosterPublicUrl(
        gigCandidate.gigDraft.poster,
      ),
      status: gigCandidate.status,
      intakePostUrl,
      intakePostDate: intakePost?.date,
      moderationPostUrl,
      moderationPostDate: moderationPost?.date,
      linkedGigPublicId: linkedGig?.publicId,
      approvedAt: gigCandidate.approvedAt,
      approvedByUserId: gigCandidate.approvedByUserId,
      rejectedAt: gigCandidate.rejectedAt,
      rejectedByUserId: gigCandidate.rejectedByUserId,
      createdAt: gigCandidate.createdAt,
      updatedAt: gigCandidate.updatedAt,
    };
    if (originalMessage !== undefined) {
      details.originalMessage = originalMessage;
    }
    if (location !== undefined) {
      details.location = location;
    }
    if (gigCandidate.suggestedVenueNames !== undefined) {
      details.suggestedVenueNames = [...gigCandidate.suggestedVenueNames];
    }
    return details;
  }

  private getOriginalMessage(
    gigCandidate: GigCandidate,
  ): AdminGigCandidateOriginalMessage | undefined {
    if (!isGigCandidateSourceMessengerUser(gigCandidate.source)) {
      return;
    }
    if (
      gigCandidate.source.originalText === undefined &&
      gigCandidate.source.image === undefined
    ) {
      return;
    }

    const url = this.telegramComposer.buildPostUrl({
      chatId: gigCandidate.source.origin.message.chatId,
      messageId: gigCandidate.source.origin.message.messageId,
    });
    if (url === undefined) {
      throw new Error(
        `Cannot build original message URL for GigCandidate ${gigCandidate.id}.`,
      );
    }
    const originalMessage: AdminGigCandidateOriginalMessage = { url };
    if (gigCandidate.source.originalText !== undefined) {
      originalMessage.text = gigCandidate.source.originalText;
    }
    if (gigCandidate.source.image !== undefined) {
      const imageUrl = this.bucketService.getPublicFileUrl(
        gigCandidate.source.image.bucketPath,
      );
      if (imageUrl === undefined) {
        throw new Error(
          `Cannot resolve original image URL for GigCandidate ${gigCandidate.id}.`,
        );
      }
      originalMessage.imageUrl = imageUrl;
    }
    return originalMessage;
  }

  private resolveSource(
    gigCandidate: GigCandidate,
    activeSourceUsersById: ReadonlyMap<string, User>,
  ): GigCandidateSourceForAdminView {
    if (gigCandidate.source.type === GigSourceType.Provider) {
      return gigCandidate.source;
    }

    const sourceUser =
      gigCandidate.source.userId !== undefined
        ? activeSourceUsersById.get(gigCandidate.source.userId)
        : undefined;

    return {
      ...gigCandidate.source,
      ...getUserSourceProfile(sourceUser),
    };
  }

  private async getActiveSourceUsersById(
    gigCandidates: readonly GigCandidate[],
  ): Promise<ReadonlyMap<string, User>> {
    const userIds = gigCandidates.flatMap((gigCandidate) =>
      gigCandidate.source.type === GigSourceType.User &&
      gigCandidate.source.userId !== undefined
        ? [gigCandidate.source.userId]
        : [],
    );

    const users = await this.userService.findActiveUsersByIds(userIds);
    return new Map(users.map((user) => [user.id, user]));
  }

  private async getLinkedGigsById(
    gigCandidates: readonly GigCandidate[],
  ): Promise<ReadonlyMap<string, PlainGig>> {
    const gigIds = [
      ...new Set(
        gigCandidates.flatMap((gigCandidate) =>
          gigCandidate.gigId ? [gigCandidate.gigId] : [],
        ),
      ),
    ];
    const gigs = await this.gigService.getGigsByIds(gigIds);
    return new Map(gigs.map((gig) => [gig.id, gig]));
  }
}
