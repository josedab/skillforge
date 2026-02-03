import { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { dependencyGraphService } from '@skillforge/dependency-graph';
import { authenticate, optionalAuth } from '../middleware/auth';

// Validation schemas
const analyzeQuerySchema = z.object({
  version: z.string().optional(),
  includeDevDependencies: z.coerce.boolean().default(false),
  maxDepth: z.coerce.number().int().min(1).max(20).default(10),
});

const impactAnalysisSchema = z.object({
  changeType: z.enum(['UPDATE', 'DEPRECATE', 'REMOVE', 'BREAKING_CHANGE']),
  targetVersion: z.string().optional(),
  changedApis: z.array(z.string()).optional(),
});

const visualizationQuerySchema = z.object({
  layout: z.enum(['FORCE', 'HIERARCHICAL', 'RADIAL', 'TREE']).default('FORCE'),
  showLabels: z.coerce.boolean().default(true),
  showVersions: z.coerce.boolean().default(false),
  highlightCycles: z.coerce.boolean().default(true),
  highlightCriticalPath: z.coerce.boolean().default(false),
  groupByType: z.coerce.boolean().default(false),
  filterTypes: z.string().optional(),
  maxDepth: z.coerce.number().int().min(1).max(20).optional(),
  focusNode: z.string().optional(),
});

export async function dependencyGraphRoutes(app: FastifyInstance): Promise<void> {
  // Analyze dependencies
  app.post('/skills/:skillId/analyze', {
    preHandler: authenticate,
    schema: {
      description: 'Analyze dependencies for a skill',
      tags: ['Dependency Graph'],
    },
  }, async (request) => {
    const { skillId } = request.params as { skillId: string };
    const query = analyzeQuerySchema.parse(request.query);

    return dependencyGraphService.analyzeDependencies({
      skillId,
      version: query.version,
      includeDevDependencies: query.includeDevDependencies,
      maxDepth: query.maxDepth,
    });
  });

  // Get dependency graph
  app.get('/skills/:skillId/graph', {
    preHandler: optionalAuth,
    schema: {
      description: 'Get the dependency graph for a skill',
      tags: ['Dependency Graph'],
    },
  }, async (request) => {
    const { skillId } = request.params as { skillId: string };
    const query = z.object({
      version: z.string().optional(),
    }).parse(request.query);

    return dependencyGraphService.getGraph(skillId, query.version);
  });

  // Get dependencies
  app.get('/skills/:skillId/dependencies', {
    preHandler: optionalAuth,
    schema: {
      description: 'Get dependencies for a skill',
      tags: ['Dependency Graph'],
    },
  }, async (request) => {
    const { skillId } = request.params as { skillId: string };

    return dependencyGraphService.getDependencies(skillId);
  });

  // Get dependents
  app.get('/skills/:skillId/dependents', {
    preHandler: optionalAuth,
    schema: {
      description: 'Get skills that depend on this skill',
      tags: ['Dependency Graph'],
    },
  }, async (request) => {
    const { skillId } = request.params as { skillId: string };

    return dependencyGraphService.getDependents(skillId);
  });

  // Detect conflicts
  app.get('/skills/:skillId/conflicts', {
    preHandler: authenticate,
    schema: {
      description: 'Detect dependency conflicts',
      tags: ['Dependency Graph'],
    },
  }, async (request) => {
    const { skillId } = request.params as { skillId: string };

    return dependencyGraphService.detectConflicts(skillId);
  });

  // Detect circular dependencies
  app.get('/skills/:skillId/cycles', {
    preHandler: authenticate,
    schema: {
      description: 'Detect circular dependencies',
      tags: ['Dependency Graph'],
    },
  }, async (request) => {
    const { skillId } = request.params as { skillId: string };

    return dependencyGraphService.detectCircularDependencies(skillId);
  });

  // Impact analysis
  app.post('/skills/:skillId/impact', {
    preHandler: authenticate,
    schema: {
      description: 'Analyze the impact of changes to a skill',
      tags: ['Dependency Graph'],
    },
  }, async (request) => {
    const { skillId } = request.params as { skillId: string };
    const body = impactAnalysisSchema.parse(request.body);

    return dependencyGraphService.analyzeImpact({
      skillId,
      changeType: body.changeType,
      targetVersion: body.targetVersion,
      changedApis: body.changedApis,
    });
  });

  // Security scan
  app.post('/skills/:skillId/security-scan', {
    preHandler: authenticate,
    schema: {
      description: 'Scan dependencies for security vulnerabilities',
      tags: ['Dependency Graph'],
    },
  }, async (request) => {
    const { skillId } = request.params as { skillId: string };

    return dependencyGraphService.scanSecurity(skillId);
  });

  // Update plan
  app.get('/skills/:skillId/update-plan', {
    preHandler: authenticate,
    schema: {
      description: 'Generate an update plan for dependencies',
      tags: ['Dependency Graph'],
    },
  }, async (request) => {
    const { skillId } = request.params as { skillId: string };

    return dependencyGraphService.generateUpdatePlan(skillId);
  });

  // Render graph visualization
  app.get('/skills/:skillId/visualization', {
    preHandler: optionalAuth,
    schema: {
      description: 'Get rendered dependency graph for visualization',
      tags: ['Dependency Graph'],
    },
  }, async (request) => {
    const { skillId } = request.params as { skillId: string };
    const query = visualizationQuerySchema.parse(request.query);

    const filterTypes = query.filterTypes?.split(',') as never[];

    return dependencyGraphService.renderGraph(skillId, {
      layout: query.layout,
      showLabels: query.showLabels,
      showVersions: query.showVersions,
      highlightCycles: query.highlightCycles,
      highlightCriticalPath: query.highlightCriticalPath,
      groupByType: query.groupByType,
      filterTypes,
      maxDepth: query.maxDepth,
      focusNode: query.focusNode,
    });
  });
}
