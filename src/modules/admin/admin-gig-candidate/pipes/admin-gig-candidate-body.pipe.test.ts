import { BadRequestException } from '@nestjs/common';
import {
  AdminGigCandidateApproveBodyPipe,
  AdminGigCandidateCreateBodyPipe,
  AdminGigCandidateGigDraftUpdateBodyPipe,
  AdminGigCandidateLookupBodyPipe,
  AdminGigCandidateRejectBodyPipe,
  AdminGigCandidateSendToModerationBodyPipe,
} from './admin-gig-candidate-body.pipe';

describe('AdminGigCandidateApproveBodyPipe', () => {
  it('should accept only expectedVersion', () => {
    const pipe = new AdminGigCandidateApproveBodyPipe();

    expect(pipe.transform({ expectedVersion: '3' })).toEqual({
      expectedVersion: 3,
    });
    expect(() =>
      pipe.transform({ expectedVersion: 3, status: 'Approved' }),
    ).toThrowError(/unsupported field/);
  });
});

describe('AdminGigCandidateCreateBodyPipe', () => {
  it('should parse multipart gigDraft JSON', () => {
    const pipe = new AdminGigCandidateCreateBodyPipe();

    expect(
      pipe.transform({
        localityId: '507f1f77bcf86cd799439012',
        gigDraft: JSON.stringify({
          communityIds: ['507f1f77bcf86cd799439011'],
          venueIds: ['507f1f77bcf86cd799439013'],
          title: 'Band',
        }),
      }),
    ).toEqual({
      localityId: '507f1f77bcf86cd799439012',
      gigDraft: {
        communityIds: ['507f1f77bcf86cd799439011'],
        venueIds: ['507f1f77bcf86cd799439013'],
        title: 'Band',
      },
    });
  });

  it('should reject a gigDraft without Community assignments', () => {
    const pipe = new AdminGigCandidateCreateBodyPipe();

    expect(() => pipe.transform({ gigDraft: {} })).toThrowError(
      /communityIds must be an array of strings/,
    );
  });

  it('should reject nullable gigDraft fields', () => {
    const pipe = new AdminGigCandidateCreateBodyPipe();

    expect(() =>
      pipe.transform({
        gigDraft: { communityIds: ['507f1f77bcf86cd799439011'], title: null },
      }),
    ).toThrowError(/title must be a string/);
  });

  it('should reject source fields outside gigDraft', () => {
    const pipe = new AdminGigCandidateCreateBodyPipe();

    expect(() =>
      pipe.transform({
        gigDraft: { communityIds: ['507f1f77bcf86cd799439011'] },
        source: { type: 'user' },
      }),
    ).toThrowError(BadRequestException);
  });

  it('should reject legacy location fields inside gigDraft', () => {
    const pipe = new AdminGigCandidateCreateBodyPipe();

    expect(() =>
      pipe.transform({
        gigDraft: {
          communityIds: ['507f1f77bcf86cd799439011'],
          city: 'Barcelona',
        },
      }),
    ).toThrowError(/unsupported field/);
  });
});

describe('AdminGigCandidateGigDraftUpdateBodyPipe', () => {
  it.each(['json', 'multipart'])(
    'should parse explicit venue suggestion changes when the request uses %s',
    (format) => {
      const pipe = new AdminGigCandidateGigDraftUpdateBodyPipe();
      const replacements = [
        { suggestedVenueName: 'New Hall', venueId: '507f1f77bcf86cd799439013' },
      ];

      const result = pipe.transform({
        expectedVersion: 1,
        gigDraft: { communityIds: [] },
        venueSuggestionReplacements:
          format === 'json' ? replacements : JSON.stringify(replacements),
        removedVenueSuggestionNames:
          format === 'json' ? ['Old Hall'] : '["Old Hall"]',
      });

      expect(result.venueSuggestionReplacements).toEqual(replacements);
      expect(result.removedVenueSuggestionNames).toEqual(['Old Hall']);
    },
  );

  it.each([
    null,
    {},
    '[',
    [{}],
    [{ suggestedVenueName: 'New Hall', venueId: 1 }],
    [{ suggestedVenueName: 'New Hall', venueId: 'id', unexpected: true }],
  ])(
    'should reject malformed venue replacements when they are %j',
    (venueSuggestionReplacements) => {
      const pipe = new AdminGigCandidateGigDraftUpdateBodyPipe();

      expect(() =>
        pipe.transform({
          expectedVersion: 1,
          gigDraft: { communityIds: [] },
          venueSuggestionReplacements,
        }),
      ).toThrowError(
        expect.objectContaining({
          name: BadRequestException.name,
          message: expect.stringMatching(
            /venueSuggestionReplacements|replacement|venueId/,
          ),
        }),
      );
    },
  );

  it.each(
    [
      null,
      {},
      '[',
      [null],
      [''],
      ['   '],
      Array.from({ length: 21 }, () => 'Hall'),
    ].map((value) => ({ value })),
  )(
    'should reject malformed removed venue suggestion names when they are %j',
    ({ value }) => {
      const pipe = new AdminGigCandidateGigDraftUpdateBodyPipe();

      expect(() =>
        pipe.transform({
          expectedVersion: 1,
          gigDraft: { communityIds: [] },
          removedVenueSuggestionNames: value,
        }),
      ).toThrowError(
        expect.objectContaining({
          name: BadRequestException.name,
          message: expect.stringContaining('removedVenueSuggestionNames'),
        }),
      );
    },
  );

  it('should parse multipart expectedVersion and gigDraft', () => {
    const pipe = new AdminGigCandidateGigDraftUpdateBodyPipe();

    expect(
      pipe.transform({
        expectedVersion: '2',
        localityId: '507f1f77bcf86cd799439012',
        gigDraft:
          '{"communityIds":["507f1f77bcf86cd799439011"],"venueIds":["507f1f77bcf86cd799439013"],"title":"Band"}',
      }),
    ).toEqual({
      expectedVersion: 2,
      localityId: '507f1f77bcf86cd799439012',
      gigDraft: {
        communityIds: ['507f1f77bcf86cd799439011'],
        venueIds: ['507f1f77bcf86cd799439013'],
        title: 'Band',
      },
    });
  });

  it('should reject an invalid expectedVersion', () => {
    const pipe = new AdminGigCandidateGigDraftUpdateBodyPipe();

    expect(() =>
      pipe.transform({ expectedVersion: -1, gigDraft: {} }),
    ).toThrowError(/expectedVersion/);
  });
});

describe('AdminGigCandidateRejectBodyPipe', () => {
  it('should accept only expectedVersion', () => {
    const pipe = new AdminGigCandidateRejectBodyPipe();

    expect(pipe.transform({ expectedVersion: 3 })).toEqual({
      expectedVersion: 3,
    });
  });
});

describe('AdminGigCandidateSendToModerationBodyPipe', () => {
  it('should accept only expectedVersion', () => {
    const pipe = new AdminGigCandidateSendToModerationBodyPipe();

    expect(pipe.transform({ expectedVersion: 3 })).toEqual({
      expectedVersion: 3,
    });
  });
});

describe('AdminGigCandidateLookupBodyPipe', () => {
  it('should trim the minimum lookup fields', () => {
    const pipe = new AdminGigCandidateLookupBodyPipe();

    expect(
      pipe.transform({ title: '  Band  ', location: ' Barcelona, ES ' }),
    ).toEqual({ title: 'Band', location: 'Barcelona, ES' });
  });

  it('should reject source data in lookup input', () => {
    const pipe = new AdminGigCandidateLookupBodyPipe();

    expect(() =>
      pipe.transform({
        title: 'Band',
        location: 'Barcelona, ES',
        originalText: 'private submission',
      }),
    ).toThrowError(/unsupported field/);
  });

  it('should accept a 300-character title', () => {
    const pipe = new AdminGigCandidateLookupBodyPipe();
    const title = 'A'.repeat(300);

    expect(pipe.transform({ title, location: 'Barcelona, ES' })).toEqual({
      title,
      location: 'Barcelona, ES',
    });
  });

  it('should reject a title longer than 300 characters', () => {
    const pipe = new AdminGigCandidateLookupBodyPipe();

    expect(() =>
      pipe.transform({ title: 'A'.repeat(301), location: 'Barcelona, ES' }),
    ).toThrowError(/between 1 and 300 characters/);
  });
});
