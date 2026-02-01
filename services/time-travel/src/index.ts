import { Prisma } from '@prisma/client';
import { prisma } from '@skillforge/database';
import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';
import * as semver from 'semver';
import { z } from 'zod';

const logger = createChildLogger('time-travel-service');

export const SnapshotTypeSchema = z.enum(['AUTO', 'MANUAL', 'PRE_MIGRATION', 'ROLLBACK_POINT']);
export type SnapshotType = z.infer<typeof SnapshotTypeSchema>;

interface SkillManifest {
  name: string;
  version: string;
  description: string;
  tools: Array<{
    name: string;
    description: string;
    parameters: unknown;
  }>;
  [key: string]: unknown;
}

export interface SnapshotData {
  id: string;
  skillId: string;
  versionId: string;
  snapshotType: SnapshotType;
  manifest: SkillManifest;
  description?: string;
  createdAt: Date;
}

export interface MigrationGuide {
  fromVersion: string;
  toVersion: string;
  breakingChanges: string[];
  deprecations: string[];
  migrationSteps: string[];
  isAutoMigrateable: boolean;
}

export class TimeTravelService {
  async createSnapshot(
    skillId: string,
    versionId: string,
    type: SnapshotType,
    options: { description?: string; createdById?: string } = {}
  ): Promise<SnapshotData> {
    const version = await prisma.skillVersion.findUnique({
      where: { id: versionId },
    });

    if (!version || version.skillId !== skillId) {
      throw Errors.notFound('Skill version not found');
    }

    const snapshot = await prisma.skillSnapshot.create({
      data: {
        skillId,
        versionId,
        snapshotType: type,
        manifest: version.manifest as Prisma.JsonObject,
        dependencies: version.dependencies as Prisma.JsonObject,
        description: options.description,
        createdById: options.createdById,
      },
    });

    logger.info({ snapshotId: snapshot.id, skillId, versionId, type }, 'Snapshot created');

    return {
      id: snapshot.id,
      skillId: snapshot.skillId,
      versionId: snapshot.versionId,
      snapshotType: snapshot.snapshotType as SnapshotType,
      manifest: snapshot.manifest as unknown as SkillManifest,
      description: snapshot.description || undefined,
      createdAt: snapshot.createdAt,
    };
  }

  async listSnapshots(skillId: string): Promise<SnapshotData[]> {
    const snapshots = await prisma.skillSnapshot.findMany({
      where: { skillId },
      orderBy: { createdAt: 'desc' },
    });

    return snapshots.map(s => ({
      id: s.id,
      skillId: s.skillId,
      versionId: s.versionId,
      snapshotType: s.snapshotType as SnapshotType,
      manifest: s.manifest as unknown as SkillManifest,
      description: s.description || undefined,
      createdAt: s.createdAt,
    }));
  }

  async rollbackToSnapshot(
    skillId: string,
    snapshotId: string,
    userId: string
  ): Promise<{ newVersionId: string; version: string }> {
    const snapshot = await prisma.skillSnapshot.findUnique({
      where: { id: snapshotId },
    });

    if (!snapshot || snapshot.skillId !== skillId) {
      throw Errors.notFound('Snapshot not found');
    }

    const skill = await prisma.skill.findUnique({
      where: { id: skillId },
      include: {
        versions: { orderBy: { publishedAt: 'desc' }, take: 1 },
      },
    });

    if (!skill) {
      throw Errors.notFound('Skill not found');
    }

    // Create a pre-rollback snapshot
    if (skill.versions.length > 0) {
      await this.createSnapshot(skillId, skill.versions[0].id, 'PRE_MIGRATION', {
        description: `Pre-rollback snapshot before rolling back to ${snapshotId}`,
        createdById: userId,
      });
    }

    // Determine new version number
    const manifest = snapshot.manifest as unknown as SkillManifest;
    const currentVersion = skill.versions[0]?.version || '0.0.0';
    const newVersion = semver.inc(currentVersion, 'patch') || `${currentVersion}-rollback`;

    // Create new version from snapshot
    const newSkillVersion = await prisma.skillVersion.create({
      data: {
        skillId,
        version: newVersion,
        manifest: snapshot.manifest as Prisma.JsonObject,
        packageUrl: '', // Would restore from storage
        packageSize: 0,
        checksum: '',
        sdkVersion: (manifest as Record<string, unknown>).copilot 
          ? ((manifest as Record<string, unknown>).copilot as Record<string, unknown>)?.sdkVersion as string 
          : '>=1.0.0',
        dependencies: snapshot.dependencies as Prisma.JsonObject,
        tools: manifest.tools as unknown as Prisma.JsonArray,
        changelog: `Rolled back to snapshot from ${snapshot.createdAt.toISOString()}`,
      },
    });

    logger.info({ skillId, snapshotId, newVersion }, 'Rolled back to snapshot');

    return { newVersionId: newSkillVersion.id, version: newVersion };
  }

  async generateMigrationGuide(
    skillId: string,
    fromVersion: string,
    toVersion: string
  ): Promise<MigrationGuide> {
    const versions = await prisma.skillVersion.findMany({
      where: {
        skillId,
        version: { in: [fromVersion, toVersion] },
      },
    });

    const from = versions.find(v => v.version === fromVersion);
    const to = versions.find(v => v.version === toVersion);

    if (!from || !to) {
      throw Errors.notFound('One or both versions not found');
    }

    const fromManifest = from.manifest as unknown as SkillManifest;
    const toManifest = to.manifest as unknown as SkillManifest;

    const breakingChanges: string[] = [];
    const deprecations: string[] = [];
    const migrationSteps: string[] = [];

    // Analyze tool changes
    const fromTools = new Map(fromManifest.tools.map(t => [t.name, t]));
    const toTools = new Map(toManifest.tools.map(t => [t.name, t]));

    // Check for removed tools
    for (const [name] of fromTools) {
      if (!toTools.has(name)) {
        breakingChanges.push(`Tool "${name}" has been removed`);
        migrationSteps.push(`Remove usage of tool "${name}" or find an alternative`);
      }
    }

    // Check for changed tool signatures
    for (const [name, toTool] of toTools) {
      const fromTool = fromTools.get(name);
      if (fromTool) {
        const fromParams = JSON.stringify(fromTool.parameters);
        const toParams = JSON.stringify(toTool.parameters);
        if (fromParams !== toParams) {
          breakingChanges.push(`Tool "${name}" parameters have changed`);
          migrationSteps.push(`Update calls to "${name}" with new parameter format`);
        }
      }
    }

    // Check for new required dependencies
    const fromDeps = from.dependencies as Record<string, string>;
    const toDeps = to.dependencies as Record<string, string>;
    for (const [dep, version] of Object.entries(toDeps)) {
      if (!fromDeps[dep]) {
        migrationSteps.push(`Install new dependency: ${dep}@${version}`);
      }
    }

    // Store migration guide
    await prisma.versionMigration.upsert({
      where: {
        skillId_fromVersion_toVersion: {
          skillId,
          fromVersion,
          toVersion,
        },
      },
      create: {
        skillId,
        fromVersion,
        toVersion,
        migrationGuide: migrationSteps.join('\n'),
        breakingChanges: breakingChanges as unknown as Prisma.JsonArray,
        deprecations: deprecations as unknown as Prisma.JsonArray,
        isAutoMigrateable: breakingChanges.length === 0,
      },
      update: {
        migrationGuide: migrationSteps.join('\n'),
        breakingChanges: breakingChanges as unknown as Prisma.JsonArray,
        deprecations: deprecations as unknown as Prisma.JsonArray,
        isAutoMigrateable: breakingChanges.length === 0,
      },
    });

    return {
      fromVersion,
      toVersion,
      breakingChanges,
      deprecations,
      migrationSteps,
      isAutoMigrateable: breakingChanges.length === 0,
    };
  }

  async getVersionHistory(skillId: string): Promise<Array<{
    version: string;
    publishedAt: Date;
    changelog?: string;
    hasSnapshot: boolean;
  }>> {
    const [versions, snapshots] = await Promise.all([
      prisma.skillVersion.findMany({
        where: { skillId },
        orderBy: { publishedAt: 'desc' },
        select: { id: true, version: true, publishedAt: true, changelog: true },
      }),
      prisma.skillSnapshot.findMany({
        where: { skillId },
        select: { versionId: true },
      }),
    ]);

    const snapshotVersionIds = new Set(snapshots.map(s => s.versionId));

    return versions.map(v => ({
      version: v.version,
      publishedAt: v.publishedAt,
      changelog: v.changelog || undefined,
      hasSnapshot: snapshotVersionIds.has(v.id),
    }));
  }

  // Version Diff Viewer
  async diffVersions(
    skillId: string,
    versionA: string,
    versionB: string
  ): Promise<VersionDiff> {
    const versions = await prisma.skillVersion.findMany({
      where: {
        skillId,
        version: { in: [versionA, versionB] },
      },
    });

    const verA = versions.find(v => v.version === versionA);
    const verB = versions.find(v => v.version === versionB);

    if (!verA || !verB) {
      throw Errors.notFound('One or both versions not found');
    }

    const manifestA = verA.manifest as unknown as SkillManifest;
    const manifestB = verB.manifest as unknown as SkillManifest;
    const toolsA = verA.tools as unknown as Array<{ name: string; description: string; parameters: unknown }>;
    const toolsB = verB.tools as unknown as Array<{ name: string; description: string; parameters: unknown }>;
    const depsA = verA.dependencies as Record<string, string>;
    const depsB = verB.dependencies as Record<string, string>;

    // Compute tool diffs
    const toolDiffs = this.diffTools(toolsA || [], toolsB || []);

    // Compute dependency diffs
    const dependencyDiffs = this.diffDependencies(depsA || {}, depsB || {});

    // Compute manifest field changes
    const fieldChanges = this.diffManifestFields(manifestA, manifestB);

    // Determine overall change type
    let changeType: 'major' | 'minor' | 'patch' = 'patch';
    if (toolDiffs.removed.length > 0 || toolDiffs.changed.some(t => t.breakingChange)) {
      changeType = 'major';
    } else if (toolDiffs.added.length > 0) {
      changeType = 'minor';
    }

    return {
      versionA,
      versionB,
      changeType,
      summary: {
        toolsAdded: toolDiffs.added.length,
        toolsRemoved: toolDiffs.removed.length,
        toolsChanged: toolDiffs.changed.length,
        dependenciesAdded: dependencyDiffs.added.length,
        dependenciesRemoved: dependencyDiffs.removed.length,
        dependenciesUpdated: dependencyDiffs.updated.length,
        fieldsChanged: fieldChanges.length,
      },
      tools: toolDiffs,
      dependencies: dependencyDiffs,
      manifestChanges: fieldChanges,
    };
  }

  async compareSnapshots(
    snapshotIdA: string,
    snapshotIdB: string
  ): Promise<SnapshotComparison> {
    const [snapA, snapB] = await Promise.all([
      prisma.skillSnapshot.findUnique({ where: { id: snapshotIdA } }),
      prisma.skillSnapshot.findUnique({ where: { id: snapshotIdB } }),
    ]);

    if (!snapA || !snapB) {
      throw Errors.notFound('One or both snapshots not found');
    }

    if (snapA.skillId !== snapB.skillId) {
      throw Errors.validation('Snapshots must be from the same skill');
    }

    const manifestA = snapA.manifest as unknown as SkillManifest;
    const manifestB = snapB.manifest as unknown as SkillManifest;

    const toolDiffs = this.diffTools(manifestA.tools || [], manifestB.tools || []);

    return {
      snapshotA: {
        id: snapA.id,
        version: manifestA.version,
        createdAt: snapA.createdAt,
        type: snapA.snapshotType as SnapshotType,
      },
      snapshotB: {
        id: snapB.id,
        version: manifestB.version,
        createdAt: snapB.createdAt,
        type: snapB.snapshotType as SnapshotType,
      },
      timeDelta: Math.abs(snapB.createdAt.getTime() - snapA.createdAt.getTime()),
      toolChanges: toolDiffs,
      canRestoreFromA: true,
      canRestoreFromB: true,
    };
  }

  async getVersionTimeline(skillId: string): Promise<VersionTimelineEvent[]> {
    const [versions, snapshots, migrations] = await Promise.all([
      prisma.skillVersion.findMany({
        where: { skillId },
        orderBy: { publishedAt: 'asc' },
        select: { id: true, version: true, publishedAt: true, changelog: true },
      }),
      prisma.skillSnapshot.findMany({
        where: { skillId },
        orderBy: { createdAt: 'asc' },
        select: { id: true, versionId: true, snapshotType: true, description: true, createdAt: true },
      }),
      prisma.versionMigration.findMany({
        where: { skillId },
        select: { fromVersion: true, toVersion: true, isAutoMigrateable: true, createdAt: true },
      }),
    ]);

    const events: VersionTimelineEvent[] = [];

    // Add version events
    for (const v of versions) {
      events.push({
        type: 'version_published',
        timestamp: v.publishedAt,
        version: v.version,
        description: v.changelog || `Version ${v.version} published`,
        metadata: { versionId: v.id },
      });
    }

    // Add snapshot events
    for (const s of snapshots) {
      const version = versions.find(v => v.id === s.versionId);
      events.push({
        type: 'snapshot_created',
        timestamp: s.createdAt,
        version: version?.version,
        description: s.description || `${s.snapshotType} snapshot created`,
        metadata: { snapshotId: s.id, snapshotType: s.snapshotType },
      });
    }

    // Add migration events
    for (const m of migrations) {
      events.push({
        type: 'migration_recorded',
        timestamp: m.createdAt,
        version: m.toVersion,
        description: `Migration from ${m.fromVersion} to ${m.toVersion}`,
        metadata: {
          fromVersion: m.fromVersion,
          toVersion: m.toVersion,
          autoMigrateable: m.isAutoMigrateable,
        },
      });
    }

    // Sort by timestamp
    events.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());

    return events;
  }

  // Private diff helper methods
  private diffTools(
    toolsA: Array<{ name: string; description: string; parameters: unknown }>,
    toolsB: Array<{ name: string; description: string; parameters: unknown }>
  ): ToolDiffs {
    const mapA = new Map(toolsA.map(t => [t.name, t]));
    const mapB = new Map(toolsB.map(t => [t.name, t]));

    const added: ToolAddition[] = [];
    const removed: ToolRemoval[] = [];
    const changed: ToolChange[] = [];

    // Find added and changed tools
    for (const [name, toolB] of mapB) {
      const toolA = mapA.get(name);
      if (!toolA) {
        added.push({
          name,
          description: toolB.description,
          parameters: toolB.parameters,
        });
      } else {
        const paramsChanged = JSON.stringify(toolA.parameters) !== JSON.stringify(toolB.parameters);
        const descChanged = toolA.description !== toolB.description;
        
        if (paramsChanged || descChanged) {
          changed.push({
            name,
            descriptionChanged: descChanged,
            oldDescription: toolA.description,
            newDescription: toolB.description,
            parametersChanged: paramsChanged,
            oldParameters: toolA.parameters,
            newParameters: toolB.parameters,
            breakingChange: paramsChanged, // Parameter changes are breaking
          });
        }
      }
    }

    // Find removed tools
    for (const [name, toolA] of mapA) {
      if (!mapB.has(name)) {
        removed.push({
          name,
          description: toolA.description,
        });
      }
    }

    return { added, removed, changed };
  }

  private diffDependencies(
    depsA: Record<string, string>,
    depsB: Record<string, string>
  ): DependencyDiffs {
    const added: DependencyChange[] = [];
    const removed: DependencyChange[] = [];
    const updated: DependencyUpdate[] = [];

    // Find added and updated dependencies
    for (const [name, versionB] of Object.entries(depsB)) {
      const versionA = depsA[name];
      if (!versionA) {
        added.push({ name, version: versionB });
      } else if (versionA !== versionB) {
        updated.push({
          name,
          oldVersion: versionA,
          newVersion: versionB,
          isUpgrade: semver.gt(semver.coerce(versionB) || '0.0.0', semver.coerce(versionA) || '0.0.0'),
        });
      }
    }

    // Find removed dependencies
    for (const [name, versionA] of Object.entries(depsA)) {
      if (!(name in depsB)) {
        removed.push({ name, version: versionA });
      }
    }

    return { added, removed, updated };
  }

  private diffManifestFields(
    manifestA: SkillManifest,
    manifestB: SkillManifest
  ): ManifestFieldChange[] {
    const changes: ManifestFieldChange[] = [];
    const fieldsToCompare = ['name', 'description', 'version'];

    for (const field of fieldsToCompare) {
      const valueA = (manifestA as Record<string, unknown>)[field];
      const valueB = (manifestB as Record<string, unknown>)[field];
      
      if (JSON.stringify(valueA) !== JSON.stringify(valueB)) {
        changes.push({
          field,
          oldValue: valueA,
          newValue: valueB,
        });
      }
    }

    return changes;
  }
}

// Diff Types
export interface VersionDiff {
  versionA: string;
  versionB: string;
  changeType: 'major' | 'minor' | 'patch';
  summary: {
    toolsAdded: number;
    toolsRemoved: number;
    toolsChanged: number;
    dependenciesAdded: number;
    dependenciesRemoved: number;
    dependenciesUpdated: number;
    fieldsChanged: number;
  };
  tools: ToolDiffs;
  dependencies: DependencyDiffs;
  manifestChanges: ManifestFieldChange[];
}

export interface ToolDiffs {
  added: ToolAddition[];
  removed: ToolRemoval[];
  changed: ToolChange[];
}

export interface ToolAddition {
  name: string;
  description: string;
  parameters: unknown;
}

export interface ToolRemoval {
  name: string;
  description: string;
}

export interface ToolChange {
  name: string;
  descriptionChanged: boolean;
  oldDescription: string;
  newDescription: string;
  parametersChanged: boolean;
  oldParameters: unknown;
  newParameters: unknown;
  breakingChange: boolean;
}

export interface DependencyDiffs {
  added: DependencyChange[];
  removed: DependencyChange[];
  updated: DependencyUpdate[];
}

export interface DependencyChange {
  name: string;
  version: string;
}

export interface DependencyUpdate {
  name: string;
  oldVersion: string;
  newVersion: string;
  isUpgrade: boolean;
}

export interface ManifestFieldChange {
  field: string;
  oldValue: unknown;
  newValue: unknown;
}

export interface SnapshotComparison {
  snapshotA: {
    id: string;
    version: string;
    createdAt: Date;
    type: SnapshotType;
  };
  snapshotB: {
    id: string;
    version: string;
    createdAt: Date;
    type: SnapshotType;
  };
  timeDelta: number;
  toolChanges: ToolDiffs;
  canRestoreFromA: boolean;
  canRestoreFromB: boolean;
}

export interface VersionTimelineEvent {
  type: 'version_published' | 'snapshot_created' | 'migration_recorded' | 'rollback_performed';
  timestamp: Date;
  version?: string;
  description: string;
  metadata?: Record<string, unknown>;
}

export const timeTravelService = new TimeTravelService();
