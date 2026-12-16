import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';
import { GigPoster, GigPosterSchema } from '../gig/gig.schema';
import { GIG_TITLE_MAX_LENGTH } from '../gig/gig.constants';
import { GigSourceType } from '../gig/types/gig-source-type.enum';
import { GigSourceUserOriginType } from '../gig/types/gig-source-user-origin-type.enum';
import { PostType } from '@shared/types/post-type.enum';
import { Messenger } from '@shared/types/messenger.enum';
import { isNonEmptyUniqueObjectIdArray } from '@shared/utils/mongoose-object-id-array';
import { GigCandidateStatus } from './types/gig-candidate-status.enum';
import { isValidSuggestedVenueNames } from './gig-candidate-venue-suggestions';
import type {
  GigCandidateSourceIdentifiedUser,
  GigCandidateSourceMessengerUser,
  GigCandidateSourceProvider,
} from './types/gig-candidate.types';

export type GigCandidateStoredSource =
  | (Omit<GigCandidateSourceIdentifiedUser, 'userId'> & {
      userId: Types.ObjectId;
    })
  | (Omit<GigCandidateSourceMessengerUser, 'userId'> & {
      userId?: Types.ObjectId;
    })
  | GigCandidateSourceProvider;

@Schema({ _id: false })
export class GigCandidatePost {
  @Prop({ type: String, enum: Messenger, required: true })
  to: Messenger;

  @Prop({
    type: String,
    enum: [PostType.Intake, PostType.Moderation],
    required: true,
  })
  type: PostType.Intake | PostType.Moderation;

  @Prop({ type: Number, required: true })
  date: number;

  @Prop({ type: Number, required: true })
  id: number;

  @Prop({ type: Number, required: true })
  chatId: number;

  @Prop({ type: String, required: false })
  fileId?: string;
}

export const GigCandidatePostSchema =
  SchemaFactory.createForClass(GigCandidatePost);

@Schema({ _id: false })
export class GigCandidateGigDraft {
  @Prop({
    type: [Types.ObjectId],
    ref: 'Community',
    required: true,
    validate: {
      validator: isNonEmptyUniqueObjectIdArray,
      message: 'communityIds must contain unique Community ObjectIds',
    },
  })
  communityIds: Types.ObjectId[];

  @Prop({
    type: [Types.ObjectId],
    ref: 'Venue',
    required: false,
    default: undefined,
    validate: {
      validator: isNonEmptyUniqueObjectIdArray,
      message: 'venueIds must contain unique Venue ObjectIds',
    },
  })
  venueIds?: Types.ObjectId[];

  @Prop({ type: String, required: false, maxlength: GIG_TITLE_MAX_LENGTH })
  title?: string;

  @Prop({ type: Number, required: false })
  date?: number;

  @Prop({ type: Number, required: false })
  endDate?: number;

  @Prop({ type: String, required: false })
  ticketsUrl?: string;

  @Prop({ type: GigPosterSchema, required: false })
  poster?: GigPoster;
}

export const GigCandidateGigDraftSchema =
  SchemaFactory.createForClass(GigCandidateGigDraft);

@Schema({ timestamps: true })
export class GigCandidate {
  @Prop({
    type: SchemaTypes.Mixed,
    required: true,
    immutable: true,
  })
  source: GigCandidateStoredSource;

  @Prop({ type: Types.ObjectId, required: false, ref: 'Locality' })
  localityId?: Types.ObjectId;

  @Prop({
    type: [String],
    required: false,
    default: undefined,
    validate: {
      validator: isValidSuggestedVenueNames,
      message: 'suggestedVenueNames must contain unique valid Venue names',
    },
  })
  suggestedVenueNames?: string[];

  @Prop({ type: GigCandidateGigDraftSchema, required: true })
  gigDraft: GigCandidateGigDraft;

  @Prop({ type: Number, required: true, min: 0, validate: Number.isInteger })
  version: number;

  @Prop({
    type: String,
    enum: GigCandidateStatus,
    required: true,
  })
  status: GigCandidateStatus;

  @Prop({ type: [GigCandidatePostSchema], required: false, default: [] })
  posts: GigCandidatePost[];

  @Prop({ type: Types.ObjectId, required: false, ref: 'Gig' })
  gigId?: Types.ObjectId;

  @Prop({ type: Date, required: false })
  approvedAt?: Date;

  @Prop({ type: Types.ObjectId, required: false, ref: 'User' })
  approvedByUserId?: Types.ObjectId;

  @Prop({ type: Date, required: false })
  rejectedAt?: Date;

  @Prop({ type: Types.ObjectId, required: false, ref: 'User' })
  rejectedByUserId?: Types.ObjectId;

  createdAt: Date;
  updatedAt: Date;
}

export type GigCandidateDocument = HydratedDocument<GigCandidate>;
export const GigCandidateSchema = SchemaFactory.createForClass(GigCandidate);

GigCandidateSchema.index({ status: 1, createdAt: -1, _id: -1 });
GigCandidateSchema.index({ gigId: 1 }, { unique: true, sparse: true });
GigCandidateSchema.index(
  {
    'source.origin.messenger': 1,
    'source.origin.message.chatId': 1,
    'source.origin.message.messageId': 1,
  },
  {
    name: 'source_messenger_message_unique',
    unique: true,
    partialFilterExpression: {
      'source.type': GigSourceType.User,
      'source.origin.type': GigSourceUserOriginType.Messenger,
    },
  },
);
