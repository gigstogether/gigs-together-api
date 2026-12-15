import {
  isValidVenueAliases,
  isValidVenueNameList,
  normalizeVenueAliases,
  normalizeVenueName,
} from './venue.validators';

describe('venue validators', () => {
  it('should normalize Venue names and aliases', () => {
    expect(normalizeVenueName(' Sala Apolo ')).toBe('Sala Apolo');
    expect(normalizeVenueAliases([' Apolo '])).toEqual(['Apolo']);
  });

  it('should accept distinct aliases', () => {
    expect(isValidVenueAliases('Sala Apolo', ['Apolo', 'Apolo 2'])).toBe(true);
  });

  it('should reject an alias equal to the canonical name', () => {
    expect(isValidVenueAliases('Sala Apolo', ['SALA APOLO'])).toBe(false);
  });
});

describe('isValidVenueNameList', () => {
  it('should accept distinct normalized names when the list is valid', () => {
    expect(isValidVenueNameList(['Sala Apolo', 'Razzmatazz'])).toBe(true);
  });

  it('should accept an empty list when no names are supplied', () => {
    expect(isValidVenueNameList([])).toBe(true);
  });

  it('should accept more than twenty names when no feature limit applies', () => {
    const names = Array.from({ length: 21 }, (_, index) => `Hall ${index}`);

    expect(isValidVenueNameList(names)).toBe(true);
  });

  it.each([
    { value: null },
    { value: undefined },
    { value: 'Sala' },
    { value: [1] },
    { value: [''] },
    { value: ['   '] },
    { value: [' Sala '] },
    { value: ['A'.repeat(161)] },
    { value: ['Sala', 'sala'] },
    { value: ['L’Hospitalet', 'L Hospitalet'] },
  ])(
    'should reject invalid name lists when the value is $value',
    ({ value }) => {
      expect(isValidVenueNameList(value)).toBe(false);
    },
  );
});
