import { Readable } from 'node:stream';

import { Messenger } from '@shared/types/messenger.enum';
import { GigCandidateStatus } from '@modules/gig-candidate/types/gig-candidate-status.enum';
import { GigSourceType } from '@modules/gig/types/gig-source-type.enum';
import { GigSourceUserOriginType } from '@modules/gig/types/gig-source-user-origin-type.enum';
import type { AdminGigCandidateDetails } from './admin-gig-candidate.types';
import {
  mapV1AdminCreateGigCandidateRequest,
  mapV1AdminGigCandidateLookupResponse,
  mapV1AdminGigCandidateResponse,
  mapV1AdminGigCandidatesListResponse,
  mapV1AdminGigCandidatesQuery,
  mapV1AdminUpdateGigCandidateGigDraftRequest,
} from './admin-gig-candidate.mapper';

function buildGigCandidateDetails(): AdminGigCandidateDetails {
  return {
    id: '507f1f77bcf86cd799439099',
    source: {
      type: GigSourceType.User,
      userId: '66a000000000000000000000042',
      displayName: 'Test User',
      isCurrentlyAdmin: false,
      telegramUsername: 'test_user',
      origin: { type: GigSourceUserOriginType.Form },
    },
    gigDraft: {
      communityIds: ['507f1f77bcf86cd799439011'],
      venueIds: ['507f1f77bcf86cd799439012'],
      title: 'Band',
      date: Date.parse('2026-08-20T00:00:00.000Z'),
    },
    location: {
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
          name: 'Razzmatazz',
          aliases: [],
          isActive: true,
        },
      ],
    },
    version: 0,
    status: GigCandidateStatus.New,
    createdAt: new Date('2026-08-01T10:00:00.000Z'),
    updatedAt: new Date('2026-08-02T10:00:00.000Z'),
  };
}

describe('mapV1AdminGigCandidatesQuery', () => {
  it('should map the HTTP status and default limit to application params', () => {
    expect(mapV1AdminGigCandidatesQuery({ status: 'new' })).toEqual({
      status: GigCandidateStatus.New,
      limit: 100,
      sortBy: undefined,
      sortOrder: undefined,
    });
  });
});

describe('mapV1AdminGigCandidateResponse', () => {
  it('should expose venue suggestions separately from selected Venues and the gigDraft', () => {
    const response = mapV1AdminGigCandidateResponse({
      ...buildGigCandidateDetails(),
      suggestedVenueNames: ['Sala Nueva'],
    });

    expect(response.suggestedVenueNames).toEqual(['Sala Nueva']);
    expect(response.venues).toEqual([
      { id: '507f1f77bcf86cd799439012', name: 'Razzmatazz' },
    ]);
    expect(response.gigDraft).not.toHaveProperty('suggestedVenueNames');
  });

  it('should omit venue suggestions when none remain', () => {
    const response = mapV1AdminGigCandidateResponse(buildGigCandidateDetails());

    expect(response).not.toHaveProperty('suggestedVenueNames');
  });

  it('should serialize application dates for the HTTP response', () => {
    expect(
      mapV1AdminGigCandidateResponse({
        ...buildGigCandidateDetails(),
        intakePostUrl: 'https://t.me/c/123/77',
        intakePostDate: 1_700_000_000_000,
        moderationPostUrl: 'https://t.me/c/124/78',
        moderationPostDate: 1_700_000_001_000,
      }),
    ).toEqual(
      expect.objectContaining({
        source: {
          type: 'user',
          userId: '66a000000000000000000000042',
          displayName: 'Test User',
          isCurrentlyAdmin: false,
          telegramUsername: 'test_user',
          origin: { type: GigSourceUserOriginType.Form },
        },
        gigDraft: expect.objectContaining({
          date: '2026-08-20',
          venueIds: ['507f1f77bcf86cd799439012'],
        }),
        locality: {
          id: '507f1f77bcf86cd799439013',
          countryIso: 'ES',
          name: 'Barcelona',
        },
        venues: [
          {
            id: '507f1f77bcf86cd799439012',
            name: 'Razzmatazz',
          },
        ],
        intakePostUrl: 'https://t.me/c/123/77',
        intakePostDate: 1_700_000_000_000,
        moderationPostUrl: 'https://t.me/c/124/78',
        moderationPostDate: 1_700_000_001_000,
        createdAt: '2026-08-01T10:00:00.000Z',
        updatedAt: '2026-08-02T10:00:00.000Z',
      }),
    );
  });

  it('should serialize provider source dates at the HTTP boundary', () => {
    const response = mapV1AdminGigCandidateResponse({
      ...buildGigCandidateDetails(),
      source: {
        type: GigSourceType.Provider,
        provider: {
          name: 'exampleProvider',
          externalEventId: 'event-1',
          sourceUrl: 'https://provider.example/event-1',
          fetchedAt: new Date('2026-08-01T00:00:00.000Z'),
          providerUpdatedAt: new Date('2026-07-31T00:00:00.000Z'),
        },
      },
    });

    expect(response.source).toEqual({
      type: 'provider',
      provider: {
        name: 'exampleProvider',
        externalEventId: 'event-1',
        sourceUrl: 'https://provider.example/event-1',
        fetchedAt: '2026-08-01T00:00:00.000Z',
        providerUpdatedAt: '2026-07-31T00:00:00.000Z',
      },
    });
  });

  it('should serialize an original message separately from messenger source', () => {
    const response = mapV1AdminGigCandidateResponse({
      ...buildGigCandidateDetails(),
      source: {
        type: GigSourceType.User,
        origin: {
          type: GigSourceUserOriginType.Messenger,
          messenger: Messenger.Telegram,
          message: { chatId: -100123, messageId: 42 },
        },
        originalText: 'Radiohead in Barcelona',
        isCurrentlyAdmin: false,
      },
      originalMessage: {
        text: 'Radiohead in Barcelona',
        imageUrl: 'https://cdn.example/suggestions/image-id',
        url: 'https://t.me/c/123/42',
      },
    });

    expect(response.source).toEqual({
      type: 'user',
      isCurrentlyAdmin: false,
      origin: {
        type: 'messenger',
        messenger: Messenger.Telegram,
      },
    });
    expect(response.originalMessage).toEqual({
      text: 'Radiohead in Barcelona',
      imageUrl: 'https://cdn.example/suggestions/image-id',
      url: 'https://t.me/c/123/42',
    });
  });

  it('should serialize an image-only original message', () => {
    const response = mapV1AdminGigCandidateResponse({
      ...buildGigCandidateDetails(),
      originalMessage: {
        imageUrl: 'https://cdn.example/suggestions/image-id',
        url: 'https://t.me/c/123/42',
      },
    });

    expect(response.originalMessage).toEqual({
      imageUrl: 'https://cdn.example/suggestions/image-id',
      url: 'https://t.me/c/123/42',
    });
  });

  it('should omit originalMessage when a candidate has no source message', () => {
    const response = mapV1AdminGigCandidateResponse(buildGigCandidateDetails());

    expect(response).not.toHaveProperty('originalMessage');
  });
});

describe('mapV1AdminCreateGigCandidateRequest', () => {
  it('should map trimmed partial gigDraft and authenticated userId', () => {
    expect(
      mapV1AdminCreateGigCandidateRequest({
        userId: '507f1f77bcf86cd799439088',
        body: {
          localityId: '507f1f77bcf86cd799439013',
          gigDraft: {
            communityIds: ['507f1f77bcf86cd799439011'],
            venueIds: ['507f1f77bcf86cd799439012'],
            title: '  Band  ',
            date: '2026-09-20',
            ticketsUrl: ' https://tickets.example/gig ',
          },
        },
      }),
    ).toEqual({
      userId: '507f1f77bcf86cd799439088',
      localityId: '507f1f77bcf86cd799439013',
      gigDraft: {
        communityIds: ['507f1f77bcf86cd799439011'],
        venueIds: ['507f1f77bcf86cd799439012'],
        title: 'Band',
        date: Date.parse('2026-09-20T00:00:00.000Z'),
        ticketsUrl: 'https://tickets.example/gig',
      },
      posterUrl: undefined,
      posterFile: undefined,
    });
  });

  it('should map the uploaded transport file to the application contract', () => {
    const buffer = Buffer.from('poster');
    const posterFile: Express.Multer.File = {
      fieldname: 'posterFile',
      originalname: 'poster.png',
      encoding: '7bit',
      buffer,
      mimetype: 'image/png',
      size: buffer.length,
      stream: Readable.from(buffer),
      destination: '',
      filename: '',
      path: '',
    };

    expect(
      mapV1AdminCreateGigCandidateRequest({
        userId: '507f1f77bcf86cd799439088',
        body: {
          gigDraft: { communityIds: ['507f1f77bcf86cd799439011'] },
        },
        posterFile,
      }).posterFile,
    ).toEqual({ buffer, mimetype: 'image/png' });
  });

  it('should reject a title longer than 300 characters', () => {
    expect(() =>
      mapV1AdminCreateGigCandidateRequest({
        userId: '507f1f77bcf86cd799439088',
        body: {
          gigDraft: {
            communityIds: ['507f1f77bcf86cd799439011'],
            title: 'A'.repeat(301),
          },
        },
      }),
    ).toThrow(/title must contain at most 300 characters/);
  });
});

describe('mapV1AdminUpdateGigCandidateGigDraftRequest', () => {
  it('should map venue suggestion changes outside the gigDraft', () => {
    const replacements = [
      { suggestedVenueName: 'New Hall', venueId: '507f1f77bcf86cd799439013' },
    ];

    const result = mapV1AdminUpdateGigCandidateGigDraftRequest({
      gigCandidateId: '507f1f77bcf86cd799439099',
      body: {
        expectedVersion: 1,
        gigDraft: { communityIds: [] },
        venueSuggestionReplacements: replacements,
        removedVenueSuggestionNames: ['Old Hall'],
      },
    });

    expect(result.venueSuggestionReplacements).toEqual(replacements);
    expect(result.removedVenueSuggestionNames).toEqual(['Old Hall']);
    expect(result.gigDraft).not.toHaveProperty('removedVenueSuggestionNames');
    expect(result.gigDraft).not.toHaveProperty('venueSuggestionReplacements');
  });

  it('should preserve expectedVersion and map only gigDraft fields', () => {
    expect(
      mapV1AdminUpdateGigCandidateGigDraftRequest({
        gigCandidateId: '507f1f77bcf86cd799439099',
        body: {
          expectedVersion: 4,
          gigDraft: {
            communityIds: ['507f1f77bcf86cd799439011'],
            title: ' Updated title ',
            posterUrl: 'https://img.example/a',
          },
        },
      }),
    ).toEqual({
      gigCandidateId: '507f1f77bcf86cd799439099',
      expectedVersion: 4,
      gigDraft: {
        communityIds: ['507f1f77bcf86cd799439011'],
        title: 'Updated title',
      },
      posterUrl: 'https://img.example/a',
      posterFile: undefined,
    });
  });
});

describe('mapV1AdminGigCandidateLookupResponse', () => {
  it('should keep the AI location hint separate from persisted draft fields', () => {
    expect(
      mapV1AdminGigCandidateLookupResponse({
        gigDraft: {
          title: 'Band',
          date: '2026-09-20',
          ticketsUrl: 'https://tickets.example/gig',
        },
        locationHint: {
          locality: 'Barcelona',
          country: 'ES',
          venue: 'Razzmatazz',
        },
        locationMatch: {
          countryIso: 'ES',
          localityId: '507f1f77bcf86cd799439011',
          venueId: '507f1f77bcf86cd799439012',
        },
      }),
    ).toEqual({
      gigDraft: {
        title: 'Band',
        date: '2026-09-20',
        ticketsUrl: 'https://tickets.example/gig',
      },
      locationHint: {
        locality: 'Barcelona',
        country: 'ES',
        venue: 'Razzmatazz',
      },
      locationMatch: {
        countryIso: 'ES',
        localityId: '507f1f77bcf86cd799439011',
        venueId: '507f1f77bcf86cd799439012',
      },
    });
  });

  it('should preserve a missing catalog match when the AI found a gig', () => {
    expect(
      mapV1AdminGigCandidateLookupResponse({
        gigDraft: { title: 'Band', date: '2026-09-20', ticketsUrl: '' },
        locationHint: { locality: 'Unknown', country: 'ES', venue: 'Unknown' },
        locationMatch: null,
      }),
    ).toEqual({
      gigDraft: { title: 'Band', date: '2026-09-20', ticketsUrl: '' },
      locationHint: { locality: 'Unknown', country: 'ES', venue: 'Unknown' },
      locationMatch: null,
    });
  });

  it('should return an empty gig draft when the AI found no gig', () => {
    expect(mapV1AdminGigCandidateLookupResponse(null)).toEqual({
      gigDraft: null,
    });
  });
});

describe('mapV1AdminGigCandidatesListResponse', () => {
  it('should wrap mapped candidates in the versioned response shape', () => {
    expect(
      mapV1AdminGigCandidatesListResponse([buildGigCandidateDetails()]),
    ).toEqual({
      gigCandidates: [
        expect.objectContaining({ id: '507f1f77bcf86cd799439099' }),
      ],
    });
  });
});
