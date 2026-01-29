import * as semver from 'semver';

import { prisma } from '@skillforge/database';
import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';

const logger = createChildLogger('version-resolver');

export interface ResolvedDependency {
  name: string;
  requestedVersion: string;
  resolvedVersion: string;
  packageUrl: string;
}

export async function resolveVersion(skillName: string, versionRange: string): Promise<string> {
  // Get all versions for this skill
  const skill = await prisma.skill.findUnique({
    where: { name: skillName },
    include: {
      versions: {
        select: { version: true, deprecatedAt: true },
        orderBy: { publishedAt: 'desc' },
      },
    },
  });

  if (!skill) {
    throw Errors.skillNotFound(skillName);
  }

  // Filter out deprecated versions unless specifically requested
  const availableVersions = skill.versions
    .filter(v => !v.deprecatedAt)
    .map(v => v.version);

  if (availableVersions.length === 0) {
    throw Errors.versionNotFound(skillName, versionRange);
  }

  // Handle special version strings
  if (versionRange === 'latest') {
    return availableVersions[0];
  }

  // Try to match the version range
  const matchedVersion = semver.maxSatisfying(availableVersions, versionRange);

  if (!matchedVersion) {
    throw Errors.versionNotFound(skillName, versionRange);
  }

  return matchedVersion;
}

export async function resolveDependencies(
  dependencies: Record<string, string>
): Promise<ResolvedDependency[]> {
  const resolved: ResolvedDependency[] = [];
  const visited = new Set<string>();
  const stack: Array<{ name: string; versionRange: string }> = [];

  // Initialize with direct dependencies
  for (const [name, versionRange] of Object.entries(dependencies)) {
    stack.push({ name, versionRange });
  }

  while (stack.length > 0) {
    const { name, versionRange } = stack.pop()!;
    
    const key = `${name}@${versionRange}`;
    if (visited.has(key)) {
      continue;
    }
    visited.add(key);

    try {
      const resolvedVersion = await resolveVersion(name, versionRange);
      
      // Get the specific version details
      const skill = await prisma.skill.findUnique({
        where: { name },
        include: {
          versions: {
            where: { version: resolvedVersion },
          },
        },
      });

      if (!skill || skill.versions.length === 0) {
        throw Errors.versionNotFound(name, resolvedVersion);
      }

      const version = skill.versions[0];
      
      resolved.push({
        name,
        requestedVersion: versionRange,
        resolvedVersion,
        packageUrl: version.packageUrl,
      });

      // Add transitive dependencies
      const deps = version.dependencies as Record<string, string> | null;
      if (deps) {
        for (const [depName, depVersion] of Object.entries(deps)) {
          stack.push({ name: depName, versionRange: depVersion });
        }
      }
    } catch (error) {
      logger.warn({ name, versionRange, error }, 'Failed to resolve dependency');
      throw error;
    }
  }

  return resolved;
}

export function isVersionNewer(current: string, candidate: string): boolean {
  return semver.gt(candidate, current);
}

export function satisfiesVersionRange(version: string, range: string): boolean {
  return semver.satisfies(version, range);
}

export function compareVersions(a: string, b: string): number {
  return semver.compare(a, b);
}
