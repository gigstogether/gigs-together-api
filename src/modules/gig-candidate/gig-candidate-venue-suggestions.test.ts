import {
  isValidSuggestedVenueNames,
  GIG_CANDIDATE_VENUE_MAX_COUNT,
} from './gig-candidate-venue-suggestions';

describe('isValidSuggestedVenueNames', () => {
  it('should accept normalized distinct names when suggestions are valid', () => {
    expect(isValidSuggestedVenueNames(['Sala Nueva', 'Another Hall'])).toBe(
      true,
    );
  });

  it.each(
    [
      undefined,
      null,
      'Sala',
      [],
      [1],
      [''],
      ['   '],
      [' Sala '],
      ['A'.repeat(161)],
      ['Sala', 'sala'],
      ['L’Hospitalet', 'L Hospitalet'],
      Array.from(
        { length: GIG_CANDIDATE_VENUE_MAX_COUNT + 1 },
        (_, index) => `Hall ${index}`,
      ),
    ].map((value) => ({ value })),
  )(
    'should reject invalid stored names when the value is $value',
    ({ value }) => {
      expect(isValidSuggestedVenueNames(value)).toBe(false);
    },
  );
});
