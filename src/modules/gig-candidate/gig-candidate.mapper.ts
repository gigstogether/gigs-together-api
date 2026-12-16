import type { User } from '@modules/auth/types/user.types';
import type { V1CreateGigCandidateRequestBody } from './types/requests/v1-create-gig-candidate-request';
import type {
  CreatePublicGigCandidateParams,
  PublicGigCandidateInput,
} from './gig-candidate.service';

export function mapV1CreateGigCandidateRequest(
  body: V1CreateGigCandidateRequestBody,
  user: User,
  posterFile: Express.Multer.File | undefined,
): CreatePublicGigCandidateParams {
  const gig: PublicGigCandidateInput = {
    communityId: body.gig.communityId,
    localityId: body.gig.localityId,
    title: body.gig.title,
    date: body.gig.date,
  };
  if (body.gig.venueIds !== undefined) {
    gig.venueIds = body.gig.venueIds;
  }
  if (body.gig.suggestedVenueNames !== undefined) {
    gig.suggestedVenueNames = body.gig.suggestedVenueNames;
  }
  if (body.gig.endDate !== undefined) {
    gig.endDate = body.gig.endDate;
  }
  if (body.gig.ticketsUrl !== undefined) {
    gig.ticketsUrl = body.gig.ticketsUrl;
  }
  if (body.gig.posterUrl !== undefined) {
    gig.posterUrl = body.gig.posterUrl;
  }

  const params: CreatePublicGigCandidateParams = {
    gig,
    user,
  };
  if (posterFile !== undefined) {
    params.posterFile = {
      buffer: posterFile.buffer,
      mimetype: posterFile.mimetype,
    };
  }

  return params;
}
