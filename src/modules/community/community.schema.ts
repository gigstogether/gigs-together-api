import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';
import { SchemaTypes, Types } from 'mongoose';
import { isValidIanaTimeZone } from '@shared/utils/is-valid-iana-time-zone';
import { isValidTranslationKey } from '@modules/translation/translation-identifiers';
import { isValidCommunitySlug } from './community.validators';

@Schema()
export class Community {
  @Prop({
    type: String,
    required: true,
    uppercase: true,
    trim: true,
  })
  countryIso: string;

  @Prop({
    type: String,
    required: true,
    lowercase: true,
    trim: true,
    validate: isValidCommunitySlug,
  })
  slug: string;

  @Prop({
    type: String,
    required: true,
    trim: true,
    validate: isValidTranslationKey,
  })
  nameTranslationKey: string;

  @Prop({
    type: String,
    required: true,
    trim: true,
    validate: isValidIanaTimeZone,
  })
  timeZone: string;

  @Prop({ type: Boolean, required: true })
  isActive: boolean;

  @Prop({ type: SchemaTypes.ObjectId, required: true, ref: 'Locality' })
  defaultLocalityId: Types.ObjectId;

  @Prop({
    type: [SchemaTypes.ObjectId],
    ref: 'Locality',
    required: true,
    default: undefined,
    validate: {
      validator: (ids: (Types.ObjectId | null)[]) =>
        ids.length > 0 &&
        ids.every((id): id is Types.ObjectId => id instanceof Types.ObjectId) &&
        new Set(ids.map((id) => id.toHexString())).size === ids.length,
      message: 'Community coverage must contain unique Locality ids',
    },
  })
  coverageLocalityIds: Types.ObjectId[];
}

export type CommunityDocument = HydratedDocument<Community>;
export const CommunitySchema = SchemaFactory.createForClass(Community);

CommunitySchema.index({ countryIso: 1, slug: 1 }, { unique: true });
CommunitySchema.index({ isActive: 1, countryIso: 1, slug: 1 });
CommunitySchema.index({ isActive: 1, coverageLocalityIds: 1 });
