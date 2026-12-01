import { model, Types } from 'mongoose';
import type { Community } from './community.schema';
import { CommunitySchema } from './community.schema';

const CommunityModel = model<Community>(
  'CommunityGeographyValidation',
  CommunitySchema,
);

describe('CommunitySchema', () => {
  it('should require explicit Community fields without defaults', () => {
    const fieldNames = [
      'countryIso',
      'slug',
      'nameTranslationKey',
      'timeZone',
      'isActive',
      'defaultLocalityId',
      'coverageLocalityIds',
    ];

    for (const fieldName of fieldNames) {
      const options = CommunitySchema.path(fieldName).options;
      expect(options.required).toBe(true);
      expect(options.default).toBeUndefined();
    }
  });

  it('should enforce unique routes and support active catalog queries', () => {
    expect(CommunitySchema.indexes()).toEqual(
      expect.arrayContaining([
        [{ countryIso: 1, slug: 1 }, expect.objectContaining({ unique: true })],
        [{ isActive: 1, countryIso: 1, slug: 1 }, expect.any(Object)],
      ]),
    );
  });

  it.each([
    { coverageLocalityIds: [] },
    { coverageLocalityIds: [null] },
    {
      coverageLocalityIds: [
        '507f1f77bcf86cd799439044',
        '507f1f77bcf86cd799439044',
      ],
    },
  ])(
    'should reject empty, null or duplicate coverage when validating storage',
    async ({ coverageLocalityIds }) => {
      const document = new CommunityModel({
        countryIso: 'ES',
        slug: 'barcelona',
        nameTranslationKey: 'barcelona.name',
        timeZone: 'Europe/Madrid',
        isActive: true,
        defaultLocalityId: new Types.ObjectId('507f1f77bcf86cd799439044'),
        coverageLocalityIds,
      });
      await expect(document.validate()).rejects.toMatchObject({
        name: 'ValidationError',
        errors: {
          coverageLocalityIds: {
            message: 'Community coverage must contain unique Locality ids',
          },
        },
      });
    },
  );

  it('should accept valid Locality references when validating storage', async () => {
    const localityId = new Types.ObjectId('507f1f77bcf86cd799439044');
    const document = new CommunityModel({
      countryIso: 'ES',
      slug: 'barcelona',
      nameTranslationKey: 'barcelona.name',
      timeZone: 'Europe/Madrid',
      isActive: true,
      defaultLocalityId: localityId,
      coverageLocalityIds: [localityId],
    });
    await expect(document.validate()).resolves.toBeUndefined();
  });
});
