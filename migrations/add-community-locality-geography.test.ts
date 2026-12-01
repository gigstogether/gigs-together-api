import { Types } from 'mongoose';
import { runCommunityGeographyMigration } from './1795824000000-add-community-locality-geography';
import type {
  CommunityGeographyMigrationState,
  CommunityGeographyMigrationStore,
} from './1795824000000-add-community-locality-geography';

const COMMUNITY_ID = new Types.ObjectId('507f1f77bcf86cd799439011');
const LOCALITY_ID = new Types.ObjectId('507f1f77bcf86cd799439044');

function createStore() {
  const state: CommunityGeographyMigrationState = {
    communities: [{ _id: COMMUNITY_ID, countryIso: 'ES', slug: 'barcelona' }],
    localities: [{ _id: LOCALITY_ID, countryIso: 'ES', name: 'Barcelona' }],
  };
  const updateCommunity =
    vi.fn<CommunityGeographyMigrationStore['updateCommunity']>();
  updateCommunity.mockImplementation((update) => {
    const community = state.communities.find(
      (entry) =>
        entry._id instanceof Types.ObjectId && entry._id.equals(update.id),
    );
    if (community === undefined) return Promise.resolve(0);
    community.defaultLocalityId = update.defaultLocalityId;
    community.coverageLocalityIds = update.coverageLocalityIds;
    return Promise.resolve(1);
  });
  const store: CommunityGeographyMigrationStore = {
    readState: () => Promise.resolve(state),
    updateCommunity,
  };
  return { state, store, updateCommunity };
}

describe('runCommunityGeographyMigration', () => {
  it('should report the explicit assignment without writes in dry-run mode', async () => {
    const { store, updateCommunity } = createStore();
    const report = await runCommunityGeographyMigration(store, true);
    expect(report.planned).toEqual([
      {
        communityId: COMMUNITY_ID.toHexString(),
        defaultLocalityId: LOCALITY_ID.toHexString(),
        coverageLocalityIds: [LOCALITY_ID.toHexString()],
      },
    ]);
    expect(updateCommunity).not.toHaveBeenCalled();
  });

  it('should be idempotent after applying the Barcelona assignment', async () => {
    const { store, updateCommunity } = createStore();
    await runCommunityGeographyMigration(store, false);
    const repeated = await runCommunityGeographyMigration(store, false);
    expect(repeated).toMatchObject({
      canApply: true,
      alreadyConfigured: 1,
      updated: 0,
    });
    expect(updateCommunity).toHaveBeenCalledTimes(1);
  });

  it.each([
    'unknown route',
    'missing Locality',
    'ambiguous Locality',
    'partial geography',
    'dangling coverage',
  ])('should block all writes when preflight finds %s', async (scenario) => {
    const { state, store, updateCommunity } = createStore();
    if (scenario === 'unknown route')
      state.communities.push({
        _id: new Types.ObjectId(),
        countryIso: 'ES',
        slug: 'madrid',
      });
    if (scenario === 'missing Locality') state.localities = [];
    if (scenario === 'ambiguous Locality')
      state.localities.push({
        _id: new Types.ObjectId(),
        countryIso: 'ES',
        name: 'Barcelona',
      });
    if (scenario === 'partial geography')
      state.communities[0].defaultLocalityId = LOCALITY_ID;
    if (scenario === 'dangling coverage') {
      state.communities[0].defaultLocalityId = LOCALITY_ID;
      state.communities[0].coverageLocalityIds = [
        LOCALITY_ID,
        new Types.ObjectId(),
      ];
    }
    const report = await runCommunityGeographyMigration(store, false);
    expect(report.canApply).toBe(false);
    expect(report.blockingReasons.length).toBeGreaterThan(0);
    expect(updateCommunity).not.toHaveBeenCalled();
  });

  it('should stop when a Community changes between preflight and the conditional write', async () => {
    const { store, updateCommunity } = createStore();
    updateCommunity.mockResolvedValue(0);
    await expect(runCommunityGeographyMigration(store, false)).rejects.toThrow(
      'changed during migration',
    );
  });
});
