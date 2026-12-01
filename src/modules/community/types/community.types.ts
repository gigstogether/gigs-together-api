export interface CommunityData {
  countryIso: string;
  slug: string;
  nameTranslationKey: string;
  timeZone: string;
  isActive: boolean;
  defaultLocalityId: string;
  coverageLocalityIds: string[];
}

export interface Community extends CommunityData {
  id: string;
}
