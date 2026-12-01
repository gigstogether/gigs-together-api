import { Types } from 'mongoose';
import type { Connection } from 'mongoose';
import { finishMigrationDryRun, isMigrationDryRun } from './migration-cli';

export interface CommunityGeographyMigrationDocument {
  _id: unknown;
  countryIso?: unknown;
  slug?: unknown;
  defaultLocalityId?: unknown;
  coverageLocalityIds?: unknown;
}

export interface GeographyMigrationLocality {
  _id: unknown;
  countryIso?: unknown;
  name?: unknown;
}

export interface CommunityGeographyMigrationState {
  communities: CommunityGeographyMigrationDocument[];
  localities: GeographyMigrationLocality[];
}

export interface CommunityGeographyMigrationUpdate {
  id: Types.ObjectId;
  countryIso: string;
  slug: string;
  defaultLocalityId: Types.ObjectId;
  coverageLocalityIds: Types.ObjectId[];
}

export interface CommunityGeographyMigrationStore {
  readState(): Promise<CommunityGeographyMigrationState>;
  updateCommunity(update: CommunityGeographyMigrationUpdate): Promise<number>;
}

interface PlannedCommunityGeography {
  communityId: string;
  defaultLocalityId: string;
  coverageLocalityIds: string[];
}

export interface CommunityGeographyMigrationReport {
  mode: 'dry-run' | 'apply';
  canApply: boolean;
  alreadyConfigured: number;
  planned: PlannedCommunityGeography[];
  blockingReasons: string[];
  updated: number;
}

export async function runCommunityGeographyMigration(
  store: CommunityGeographyMigrationStore,
  isDryRun: boolean,
): Promise<CommunityGeographyMigrationReport> {
  const state = await store.readState();
  const localityIds = new Set(
    state.localities.flatMap((locality) =>
      locality._id instanceof Types.ObjectId
        ? [locality._id.toHexString()]
        : [],
    ),
  );
  const updates: CommunityGeographyMigrationUpdate[] = [];
  const blockingReasons: string[] = [];
  let alreadyConfigured = 0;

  for (const community of state.communities) {
    if (
      !(community._id instanceof Types.ObjectId) ||
      typeof community.countryIso !== 'string' ||
      typeof community.slug !== 'string'
    ) {
      blockingReasons.push('A Community has an invalid id or route.');
      continue;
    }
    const route = `${community.countryIso}/${community.slug}`;
    if (
      community.defaultLocalityId !== undefined ||
      community.coverageLocalityIds !== undefined
    ) {
      const coverage = community.coverageLocalityIds;
      if (
        !(community.defaultLocalityId instanceof Types.ObjectId) ||
        !Array.isArray(coverage) ||
        !coverage.every(
          (id): id is Types.ObjectId => id instanceof Types.ObjectId,
        )
      ) {
        blockingReasons.push(`${route} has incomplete or invalid geography.`);
        continue;
      }
      const ids = coverage.map((id) => id.toHexString());
      if (
        new Set(ids).size !== ids.length ||
        !ids.includes(community.defaultLocalityId.toHexString()) ||
        ids.some((id) => !localityIds.has(id))
      ) {
        blockingReasons.push(
          `${route} has invalid Locality references or coverage.`,
        );
      } else {
        alreadyConfigured += 1;
      }
      continue;
    }

    // This assignment is explicit. Other routes require a separate reviewed mapping.
    if (community.countryIso !== 'ES' || community.slug !== 'barcelona') {
      blockingReasons.push(
        `${route} needs an explicit default Locality assignment.`,
      );
      continue;
    }
    const matches = state.localities.filter(
      (locality) =>
        locality.countryIso === 'ES' && locality.name === 'Barcelona',
    );
    if (matches.length !== 1 || !(matches[0]._id instanceof Types.ObjectId)) {
      blockingReasons.push(
        `${route} requires exactly one ES Locality named Barcelona.`,
      );
      continue;
    }
    updates.push({
      id: community._id,
      countryIso: community.countryIso,
      slug: community.slug,
      defaultLocalityId: matches[0]._id,
      coverageLocalityIds: [matches[0]._id],
    });
  }

  const report: CommunityGeographyMigrationReport = {
    mode: isDryRun ? 'dry-run' : 'apply',
    canApply: blockingReasons.length === 0,
    alreadyConfigured,
    planned: updates.map((update) => ({
      communityId: update.id.toHexString(),
      defaultLocalityId: update.defaultLocalityId.toHexString(),
      coverageLocalityIds: update.coverageLocalityIds.map((id) =>
        id.toHexString(),
      ),
    })),
    blockingReasons,
    updated: 0,
  };
  if (!isDryRun && report.canApply) {
    for (const update of updates) {
      if ((await store.updateCommunity(update)) !== 1) {
        throw new Error(
          `Community ${update.countryIso}/${update.slug} changed during migration. Inspect it before retrying.`,
        );
      }
      report.updated += 1;
    }
  }
  return report;
}

function createMongoStore(
  connection: Connection,
): CommunityGeographyMigrationStore {
  const communities =
    connection.collection<Omit<CommunityGeographyMigrationDocument, '_id'>>(
      'communities',
    );
  const localities =
    connection.collection<GeographyMigrationLocality>('localities');
  return {
    async readState() {
      const [communityRows, localityRows] = await Promise.all([
        communities
          .find(
            {},
            {
              projection: {
                _id: 1,
                countryIso: 1,
                slug: 1,
                defaultLocalityId: 1,
                coverageLocalityIds: 1,
              },
            },
          )
          .toArray(),
        localities
          .find({}, { projection: { _id: 1, countryIso: 1, name: 1 } })
          .toArray(),
      ]);
      return { communities: communityRows, localities: localityRows };
    },
    async updateCommunity(update) {
      const result = await communities.updateOne(
        {
          _id: update.id,
          countryIso: update.countryIso,
          slug: update.slug,
          defaultLocalityId: { $exists: false },
          coverageLocalityIds: { $exists: false },
        },
        {
          $set: {
            defaultLocalityId: update.defaultLocalityId,
            coverageLocalityIds: update.coverageLocalityIds,
          },
        },
      );
      return result.matchedCount;
    },
  };
}

export async function up(connection: Connection): Promise<void> {
  const isDryRun = isMigrationDryRun();
  const report = await runCommunityGeographyMigration(
    createMongoStore(connection),
    isDryRun,
  );
  console.info(JSON.stringify(report, null, 2));
  if (!report.canApply) {
    throw new Error(
      `Community geography migration blocked: ${report.blockingReasons.join(' ')}`,
    );
  }
  finishMigrationDryRun(isDryRun);
}

export function down(_connection: Connection): Promise<void> {
  return Promise.reject(
    new Error(
      'Community geography rollback requires a deployment rollback and an explicit data migration.',
    ),
  );
}
