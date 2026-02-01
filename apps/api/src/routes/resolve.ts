import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { prisma } from '@skillforge/database';
import * as semver from 'semver';

// Validation schemas
const resolveSchema = z.object({
  skills: z.array(z.object({
    name: z.string(),
    version: z.string().optional(), // Can be range like "^1.0.0"
  })).min(1).max(50),
});

interface ResolvedDependency {
  name: string;
  version: string;
  direct: boolean;
  dependencies: Record<string, string>;
}

interface ResolutionResult {
  resolved: ResolvedDependency[];
  conflicts: Array<{
    package: string;
    required: string[];
    reason: string;
  }>;
  securityWarnings: Array<{
    package: string;
    version: string;
    severity: string;
    message: string;
  }>;
  lockfile: Record<string, {
    version: string;
    resolved: string;
    integrity: string;
    dependencies?: Record<string, string>;
  }>;
}

const resolveRoutes: FastifyPluginAsync = async (fastify) => {
  // Get dependency tree for a skill
  fastify.get<{
    Params: { skillName: string };
    Querystring: { version?: string; depth?: string };
  }>('/skills/:skillName/dependencies', async (request, reply) => {
    const { skillName } = request.params;
    const { version, depth = '10' } = request.query;
    const decodedName = decodeURIComponent(skillName);
    const maxDepth = Math.min(parseInt(depth), 20);

    const skill = await prisma.skill.findFirst({
      where: { name: decodedName },
      include: {
        versions: {
          where: version ? { version } : {},
          orderBy: { publishedAt: 'desc' },
          take: 1,
        },
      },
    });

    if (!skill) {
      return reply.status(404).send({
        error: 'Not Found',
        message: 'Skill not found',
      });
    }

    const skillVersion = skill.versions[0];
    if (!skillVersion) {
      return reply.status(404).send({
        error: 'Not Found',
        message: 'Version not found',
      });
    }

    const dependencies = skillVersion.dependencies as Record<string, string>;
    const tree = await buildDependencyTree(decodedName, skillVersion.version, dependencies, 0, maxDepth);

    // Flatten for summary
    const flatDeps = flattenDependencies(tree);

    return reply.send({
      skill: {
        name: skill.name,
        version: skillVersion.version,
      },
      tree,
      flat: flatDeps,
      stats: {
        totalDependencies: flatDeps.length,
        directDependencies: Object.keys(dependencies).length,
        maxDepth: getMaxDepth(tree),
      },
    });
  });

  // Resolve dependencies for multiple skills
  fastify.post<{
    Body: z.infer<typeof resolveSchema>;
  }>('/resolve', async (request, reply) => {
    const { skills } = resolveSchema.parse(request.body);

    const result = await resolveDependencies(skills);

    return reply.send(result);
  });

  // Check for dependency conflicts
  fastify.post<{
    Body: { skills: Array<{ name: string; version?: string }> };
  }>('/resolve/check-conflicts', async (request, reply) => {
    const { skills } = request.body;

    const conflicts = await checkConflicts(skills);

    return reply.send({
      hasConflicts: conflicts.length > 0,
      conflicts,
    });
  });

  // Generate lockfile
  fastify.post<{
    Body: z.infer<typeof resolveSchema>;
  }>('/resolve/lockfile', async (request, reply) => {
    const { skills } = resolveSchema.parse(request.body);

    const result = await resolveDependencies(skills);

    reply.header('Content-Type', 'application/json');
    reply.header('Content-Disposition', 'attachment; filename="skillforge.lock"');

    return reply.send({
      lockfileVersion: 1,
      generatedAt: new Date().toISOString(),
      packages: result.lockfile,
    });
  });

  // Get security vulnerabilities in dependency tree
  fastify.get<{
    Params: { skillName: string };
    Querystring: { version?: string };
  }>('/skills/:skillName/dependencies/security', async (request, reply) => {
    const { skillName } = request.params;
    const { version } = request.query;
    const decodedName = decodeURIComponent(skillName);

    const skill = await prisma.skill.findFirst({
      where: { name: decodedName },
      include: {
        versions: {
          where: version ? { version } : {},
          orderBy: { publishedAt: 'desc' },
          take: 1,
        },
      },
    });

    if (!skill) {
      return reply.status(404).send({
        error: 'Not Found',
        message: 'Skill not found',
      });
    }

    const skillVersion = skill.versions[0];
    if (!skillVersion) {
      return reply.status(404).send({
        error: 'Not Found',
        message: 'Version not found',
      });
    }

    const dependencies = skillVersion.dependencies as Record<string, string>;
    const vulnerabilities = await checkSecurityVulnerabilities(dependencies);

    return reply.send({
      skill: {
        name: skill.name,
        version: skillVersion.version,
      },
      vulnerabilities,
      stats: {
        total: vulnerabilities.length,
        critical: vulnerabilities.filter(v => v.severity === 'CRITICAL').length,
        high: vulnerabilities.filter(v => v.severity === 'HIGH').length,
        medium: vulnerabilities.filter(v => v.severity === 'MEDIUM').length,
        low: vulnerabilities.filter(v => v.severity === 'LOW').length,
      },
    });
  });
};

interface DependencyNode {
  name: string;
  version: string;
  dependencies: DependencyNode[];
}

async function buildDependencyTree(
  name: string,
  version: string,
  dependencies: Record<string, string>,
  currentDepth: number,
  maxDepth: number
): Promise<DependencyNode> {
  const children: DependencyNode[] = [];

  if (currentDepth < maxDepth && Object.keys(dependencies).length > 0) {
    for (const [depName, depRange] of Object.entries(dependencies)) {
      const depSkill = await prisma.skill.findFirst({
        where: { name: depName },
        include: {
          versions: {
            orderBy: { publishedAt: 'desc' },
          },
        },
      });

      if (depSkill && depSkill.versions.length > 0) {
        // Find best matching version
        const matchingVersion = depSkill.versions.find(v => 
          semver.satisfies(v.version, depRange)
        ) || depSkill.versions[0];

        const depDependencies = matchingVersion.dependencies as Record<string, string>;

        const childTree = await buildDependencyTree(
          depName,
          matchingVersion.version,
          depDependencies,
          currentDepth + 1,
          maxDepth
        );

        children.push(childTree);
      } else {
        // Dependency not found in registry
        children.push({
          name: depName,
          version: depRange,
          dependencies: [],
        });
      }
    }
  }

  return {
    name,
    version,
    dependencies: children,
  };
}

function flattenDependencies(tree: DependencyNode, result: Map<string, string> = new Map()): Array<{ name: string; version: string }> {
  for (const dep of tree.dependencies) {
    if (!result.has(dep.name)) {
      result.set(dep.name, dep.version);
      flattenDependencies(dep, result);
    }
  }
  return Array.from(result.entries()).map(([name, version]) => ({ name, version }));
}

function getMaxDepth(tree: DependencyNode, currentDepth: number = 0): number {
  if (tree.dependencies.length === 0) {
    return currentDepth;
  }
  return Math.max(...tree.dependencies.map(dep => getMaxDepth(dep, currentDepth + 1)));
}

async function resolveDependencies(
  skills: Array<{ name: string; version?: string }>
): Promise<ResolutionResult> {
  const resolved: ResolvedDependency[] = [];
  const conflicts: ResolutionResult['conflicts'] = [];
  const securityWarnings: ResolutionResult['securityWarnings'] = [];
  const lockfile: ResolutionResult['lockfile'] = {};
  const versionMap = new Map<string, { version: string; requiredBy: string[] }>();

  for (const skill of skills) {
    const skillData = await prisma.skill.findFirst({
      where: { name: skill.name },
      include: {
        versions: {
          orderBy: { publishedAt: 'desc' },
        },
      },
    });

    if (!skillData || skillData.versions.length === 0) {
      conflicts.push({
        package: skill.name,
        required: [skill.version || 'latest'],
        reason: 'Package not found in registry',
      });
      continue;
    }

    // Find matching version
    let matchingVersion = skillData.versions[0];
    if (skill.version && skill.version !== 'latest') {
      const found = skillData.versions.find(v => 
        semver.satisfies(v.version, skill.version!)
      );
      if (found) {
        matchingVersion = found;
      } else {
        conflicts.push({
          package: skill.name,
          required: [skill.version],
          reason: `No version satisfies ${skill.version}`,
        });
        continue;
      }
    }

    const dependencies = matchingVersion.dependencies as Record<string, string>;

    resolved.push({
      name: skill.name,
      version: matchingVersion.version,
      direct: true,
      dependencies,
    });

    // Track version for conflict detection
    const existing = versionMap.get(skill.name);
    if (existing && existing.version !== matchingVersion.version) {
      conflicts.push({
        package: skill.name,
        required: [existing.version, matchingVersion.version],
        reason: 'Multiple versions required',
      });
    } else {
      versionMap.set(skill.name, {
        version: matchingVersion.version,
        requiredBy: ['direct'],
      });
    }

    // Add to lockfile
    lockfile[skill.name] = {
      version: matchingVersion.version,
      resolved: matchingVersion.packageUrl,
      integrity: `sha256-${matchingVersion.checksum}`,
      dependencies: Object.keys(dependencies).length > 0 ? dependencies : undefined,
    };

    // Check for deprecated
    if (skillData.isDeprecated) {
      securityWarnings.push({
        package: skill.name,
        version: matchingVersion.version,
        severity: 'WARNING',
        message: skillData.deprecationMessage || 'This package is deprecated',
      });
    }

    // Recursively resolve dependencies
    for (const [depName, depRange] of Object.entries(dependencies)) {
      await resolveTransitiveDependency(
        depName,
        depRange,
        skill.name,
        resolved,
        conflicts,
        securityWarnings,
        lockfile,
        versionMap
      );
    }
  }

  return { resolved, conflicts, securityWarnings, lockfile };
}

async function resolveTransitiveDependency(
  name: string,
  versionRange: string,
  requiredBy: string,
  resolved: ResolvedDependency[],
  conflicts: ResolutionResult['conflicts'],
  securityWarnings: ResolutionResult['securityWarnings'],
  lockfile: ResolutionResult['lockfile'],
  versionMap: Map<string, { version: string; requiredBy: string[] }>
): Promise<void> {
  // Check if already resolved
  const existing = versionMap.get(name);
  if (existing) {
    // Check if existing version satisfies this requirement
    if (semver.satisfies(existing.version, versionRange)) {
      existing.requiredBy.push(requiredBy);
      return;
    } else {
      conflicts.push({
        package: name,
        required: [existing.version, versionRange],
        reason: `${requiredBy} requires ${versionRange} but ${existing.requiredBy[0]} has ${existing.version}`,
      });
      return;
    }
  }

  const skillData = await prisma.skill.findFirst({
    where: { name },
    include: {
      versions: {
        orderBy: { publishedAt: 'desc' },
      },
    },
  });

  if (!skillData || skillData.versions.length === 0) {
    conflicts.push({
      package: name,
      required: [versionRange],
      reason: `Dependency ${name} not found (required by ${requiredBy})`,
    });
    return;
  }

  const matchingVersion = skillData.versions.find(v =>
    semver.satisfies(v.version, versionRange)
  );

  if (!matchingVersion) {
    conflicts.push({
      package: name,
      required: [versionRange],
      reason: `No version of ${name} satisfies ${versionRange} (required by ${requiredBy})`,
    });
    return;
  }

  const dependencies = matchingVersion.dependencies as Record<string, string>;

  resolved.push({
    name,
    version: matchingVersion.version,
    direct: false,
    dependencies,
  });

  versionMap.set(name, {
    version: matchingVersion.version,
    requiredBy: [requiredBy],
  });

  lockfile[name] = {
    version: matchingVersion.version,
    resolved: matchingVersion.packageUrl,
    integrity: `sha256-${matchingVersion.checksum}`,
    dependencies: Object.keys(dependencies).length > 0 ? dependencies : undefined,
  };

  // Recursively resolve this dependency's dependencies
  for (const [depName, depRange] of Object.entries(dependencies)) {
    await resolveTransitiveDependency(
      depName,
      depRange,
      name,
      resolved,
      conflicts,
      securityWarnings,
      lockfile,
      versionMap
    );
  }
}

async function checkConflicts(
  skills: Array<{ name: string; version?: string }>
): Promise<ResolutionResult['conflicts']> {
  const result = await resolveDependencies(skills);
  return result.conflicts;
}

async function checkSecurityVulnerabilities(
  dependencies: Record<string, string>
): Promise<Array<{ package: string; version: string; severity: string; message: string; advisory?: string }>> {
  const vulnerabilities: Array<{ package: string; version: string; severity: string; message: string; advisory?: string }> = [];

  for (const [depName, depRange] of Object.entries(dependencies)) {
    const skill = await prisma.skill.findFirst({
      where: { name: depName },
      include: {
        versions: {
          orderBy: { publishedAt: 'desc' },
          take: 1,
        },
      },
    });

    if (skill) {
      // Check for deprecated
      if (skill.isDeprecated) {
        vulnerabilities.push({
          package: depName,
          version: depRange,
          severity: 'MEDIUM',
          message: skill.deprecationMessage || 'This package is deprecated',
        });
      }

      // Check security status
      if (skill.securityStatus === 'FAILED') {
        vulnerabilities.push({
          package: depName,
          version: depRange,
          severity: 'HIGH',
          message: 'This package has known security vulnerabilities',
        });
      }

      // Check if version is outdated
      if (skill.versions[0]) {
        const latestVersion = skill.versions[0].version;
        if (!semver.satisfies(latestVersion, depRange)) {
          vulnerabilities.push({
            package: depName,
            version: depRange,
            severity: 'LOW',
            message: `Newer version ${latestVersion} available`,
          });
        }
      }
    }
  }

  return vulnerabilities;
}

export default resolveRoutes;
