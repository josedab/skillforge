import { Prisma } from '@prisma/client';
import { prisma } from '@skillforge/database';
import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';
import { v4 as uuidv4 } from 'uuid';

import {
  DependencyType,
  NodeType,
  ImpactLevel,
  GraphNode,
  GraphEdge,
  DependencyGraph,
  GraphMetrics,
  SkillDependency,
  DependencyConflict,
  CircularDependency,
  ImpactAnalysis,
  ImpactedSkill,
  BreakingChange,
  SecurityVulnerability,
  SecurityReport,
  UpdateRecommendation,
  UpdatePlan,
  VisualizationOptions,
  RenderedGraph,
  AnalyzeDependenciesInput,
  ImpactAnalysisInput,
  NODE_COLORS,
  EDGE_COLORS,
} from './types';

const logger = createChildLogger('dependency-graph-service');

export class DependencyGraphService {
  // ============================================================================
  // Dependency Analysis
  // ============================================================================

  async analyzeDependencies(input: AnalyzeDependenciesInput): Promise<DependencyGraph> {
    const skill = await prisma.skill.findUnique({
      where: { id: input.skillId },
      include: {
        versions: {
          where: input.version ? { version: input.version } : { isLatest: true },
          take: 1,
        },
      },
    });

    if (!skill) {
      throw Errors.notFound('Skill not found');
    }

    const version = skill.versions[0];
    if (!version) {
      throw Errors.notFound('Skill version not found');
    }

    // Check for existing graph
    const existing = await prisma.dependencyGraph.findFirst({
      where: {
        skillId: input.skillId,
        version: version.version,
      },
    });

    if (existing && existing.status === 'COMPLETE') {
      return this.mapGraph(existing);
    }

    // Create new analysis
    const graphRecord = await prisma.dependencyGraph.upsert({
      where: {
        id: existing?.id || uuidv4(),
      },
      create: {
        skillId: input.skillId,
        version: version.version,
        status: 'ANALYZING',
        nodes: [],
        edges: [],
        nodeCount: 0,
        edgeCount: 0,
        maxDepth: 0,
      },
      update: {
        status: 'ANALYZING',
      },
    });

    try {
      // Analyze dependencies recursively
      const { nodes, edges } = await this.buildGraph(
        input.skillId,
        version.version,
        input.maxDepth,
        input.includeDevDependencies
      );

      // Calculate metrics
      const metrics = this.calculateMetrics(nodes, edges);

      // Update graph record
      const updated = await prisma.dependencyGraph.update({
        where: { id: graphRecord.id },
        data: {
          nodes: nodes as unknown as Prisma.JsonArray,
          edges: edges as unknown as Prisma.JsonArray,
          nodeCount: metrics.nodeCount,
          edgeCount: metrics.edgeCount,
          maxDepth: metrics.maxDepth,
          status: 'COMPLETE',
          analyzedAt: new Date(),
        },
      });

      logger.info({
        skillId: input.skillId,
        nodeCount: metrics.nodeCount,
        edgeCount: metrics.edgeCount,
      }, 'Dependency analysis complete');

      return {
        ...this.mapGraph(updated),
        nodes,
        edges,
        metrics,
      };
    } catch (err) {
      await prisma.dependencyGraph.update({
        where: { id: graphRecord.id },
        data: { status: 'FAILED' },
      });

      throw err;
    }
  }

  async getGraph(skillId: string, version?: string): Promise<DependencyGraph | null> {
    const where: Prisma.DependencyGraphWhereInput = { skillId };
    if (version) {
      where.version = version;
    }

    const graph = await prisma.dependencyGraph.findFirst({
      where,
      orderBy: { analyzedAt: 'desc' },
    });

    return graph ? this.mapGraph(graph) : null;
  }

  async getDependencies(skillId: string): Promise<SkillDependency[]> {
    const deps = await prisma.skillDependency.findMany({
      where: { skillId },
      include: {
        dependencySkill: {
          select: { id: true, name: true, slug: true },
        },
      },
    });

    return deps.map(d => ({
      id: d.id,
      skillId: d.skillId,
      dependencySkillId: d.dependencySkillId || undefined,
      externalPackage: d.externalPackage || undefined,
      type: d.type as DependencyType,
      version: d.version || undefined,
      versionConstraint: d.versionConstraint || undefined,
      isOptional: d.isOptional,
      isDev: d.isDev,
      resolutionPath: d.resolutionPath as string[] | undefined,
      createdAt: d.createdAt,
    }));
  }

  async getDependents(skillId: string): Promise<SkillDependency[]> {
    const deps = await prisma.skillDependency.findMany({
      where: { dependencySkillId: skillId },
      include: {
        skill: {
          select: { id: true, name: true, slug: true },
        },
      },
    });

    return deps.map(d => ({
      id: d.id,
      skillId: d.skillId,
      dependencySkillId: d.dependencySkillId || undefined,
      externalPackage: d.externalPackage || undefined,
      type: d.type as DependencyType,
      version: d.version || undefined,
      versionConstraint: d.versionConstraint || undefined,
      isOptional: d.isOptional,
      isDev: d.isDev,
      resolutionPath: d.resolutionPath as string[] | undefined,
      createdAt: d.createdAt,
    }));
  }

  // ============================================================================
  // Conflict Detection
  // ============================================================================

  async detectConflicts(skillId: string): Promise<DependencyConflict[]> {
    const deps = await this.getDependencies(skillId);
    const conflicts: DependencyConflict[] = [];

    // Group by package
    const packageVersions = new Map<string, Array<{ skillId: string; version: string }>>();

    for (const dep of deps) {
      const pkg = dep.externalPackage || dep.dependencySkillId || '';
      if (!pkg) continue;

      if (!packageVersions.has(pkg)) {
        packageVersions.set(pkg, []);
      }
      packageVersions.get(pkg)!.push({
        skillId: dep.skillId,
        version: dep.version || dep.versionConstraint || 'latest',
      });
    }

    // Find conflicts
    for (const [pkg, versions] of packageVersions) {
      const uniqueVersions = [...new Set(versions.map(v => v.version))];
      if (uniqueVersions.length > 1) {
        conflicts.push({
          package: pkg,
          requiredVersions: await Promise.all(
            versions.map(async v => {
              const skill = await prisma.skill.findUnique({
                where: { id: v.skillId },
                select: { name: true },
              });
              return {
                skillId: v.skillId,
                skillName: skill?.name || 'Unknown',
                version: v.version,
              };
            })
          ),
          severity: this.assessConflictSeverity(uniqueVersions) ? 'ERROR' : 'WARNING',
          message: `Multiple versions required: ${uniqueVersions.join(', ')}`,
        });
      }
    }

    return conflicts;
  }

  async detectCircularDependencies(skillId: string): Promise<CircularDependency[]> {
    const graph = await this.getGraph(skillId);
    if (!graph || graph.nodes.length === 0) {
      return [];
    }

    const cycles: CircularDependency[] = [];
    const visited = new Set<string>();
    const stack = new Set<string>();

    const dfs = (nodeId: string, path: string[]): void => {
      if (stack.has(nodeId)) {
        // Found a cycle
        const cycleStart = path.indexOf(nodeId);
        const cycle = path.slice(cycleStart);
        cycle.push(nodeId);

        cycles.push({
          cycle,
          skillNames: cycle.map(id => {
            const node = graph.nodes.find(n => n.id === id);
            return node?.name || id;
          }),
          severity: this.assessCycleSeverity(cycle.length),
        });
        return;
      }

      if (visited.has(nodeId)) return;

      visited.add(nodeId);
      stack.add(nodeId);

      const outEdges = graph.edges.filter(e => e.source === nodeId);
      for (const edge of outEdges) {
        dfs(edge.target, [...path, nodeId]);
      }

      stack.delete(nodeId);
    };

    for (const node of graph.nodes) {
      if (!visited.has(node.id)) {
        dfs(node.id, []);
      }
    }

    return cycles;
  }

  // ============================================================================
  // Impact Analysis
  // ============================================================================

  async analyzeImpact(input: ImpactAnalysisInput): Promise<ImpactAnalysis> {
    const skill = await prisma.skill.findUnique({
      where: { id: input.skillId },
    });

    if (!skill) {
      throw Errors.notFound('Skill not found');
    }

    // Get all dependents
    const allDependents = await this.findAllDependents(input.skillId, 10);

    // Categorize impact
    const impactedSkills: ImpactedSkill[] = [];
    const breakingChanges: BreakingChange[] = [];

    for (const dep of allDependents) {
      const effort = this.estimateEffort(dep.depth, input.changeType);

      impactedSkills.push({
        skillId: dep.skillId,
        skillName: dep.skillName,
        version: dep.version,
        impactType: dep.depth === 1 ? 'DIRECT' : 'TRANSITIVE',
        depth: dep.depth,
        pathFromSource: dep.path,
        breakingChangeCount: input.changeType === 'BREAKING_CHANGE' ? 1 : 0,
        estimatedEffort: effort,
      });
    }

    // Generate breaking changes if applicable
    if (input.changeType === 'BREAKING_CHANGE' && input.changedApis) {
      for (const api of input.changedApis) {
        breakingChanges.push({
          type: 'API_CHANGED',
          path: api,
          description: `API ${api} has breaking changes`,
          affectedSkills: impactedSkills.filter(s => s.depth === 1).map(s => s.skillId),
        });
      }
    }

    const directlyAffected = impactedSkills.filter(s => s.impactType === 'DIRECT').length;
    const transitivelyAffected = impactedSkills.filter(s => s.impactType === 'TRANSITIVE').length;

    const analysis: ImpactAnalysis = {
      id: uuidv4(),
      skillId: input.skillId,
      targetVersion: input.targetVersion,
      impactedSkills,
      totalAffected: impactedSkills.length,
      directlyAffected,
      transitivelyAffected,
      breakingChanges,
      riskLevel: this.assessRiskLevel(impactedSkills.length, breakingChanges.length),
      analyzedAt: new Date(),
    };

    logger.info({
      skillId: input.skillId,
      totalAffected: analysis.totalAffected,
      riskLevel: analysis.riskLevel,
    }, 'Impact analysis complete');

    return analysis;
  }

  // ============================================================================
  // Security Scanning
  // ============================================================================

  async scanSecurity(skillId: string): Promise<SecurityReport> {
    const deps = await this.getDependencies(skillId);

    // In production, integrate with npm audit, Snyk, or similar
    const vulnerabilities: SecurityVulnerability[] = [];

    // Mock vulnerability check
    for (const dep of deps.filter(d => d.externalPackage)) {
      const vulns = await this.checkVulnerabilities(dep.externalPackage!, dep.version);
      vulnerabilities.push(...vulns.map(v => ({
        ...v,
        affectedSkills: [skillId],
      })));
    }

    const report: SecurityReport = {
      skillId,
      vulnerabilities,
      totalVulnerabilities: vulnerabilities.length,
      criticalCount: vulnerabilities.filter(v => v.severity === 'CRITICAL').length,
      highCount: vulnerabilities.filter(v => v.severity === 'HIGH').length,
      mediumCount: vulnerabilities.filter(v => v.severity === 'MEDIUM').length,
      lowCount: vulnerabilities.filter(v => v.severity === 'LOW').length,
      lastScannedAt: new Date(),
    };

    logger.info({
      skillId,
      vulnerabilityCount: report.totalVulnerabilities,
    }, 'Security scan complete');

    return report;
  }

  // ============================================================================
  // Update Recommendations
  // ============================================================================

  async generateUpdatePlan(skillId: string): Promise<UpdatePlan> {
    const deps = await this.getDependencies(skillId);
    const recommendations: UpdateRecommendation[] = [];

    for (const dep of deps.filter(d => d.externalPackage)) {
      const rec = await this.checkForUpdates(dep.externalPackage!, dep.version);
      if (rec) {
        recommendations.push(rec);
      }
    }

    const plan: UpdatePlan = {
      skillId,
      recommendations,
      safeUpdates: recommendations.filter(r => !r.breakingChanges && r.updateType !== 'MAJOR'),
      breakingUpdates: recommendations.filter(r => r.breakingChanges || r.updateType === 'MAJOR'),
      securityUpdates: recommendations.filter(r => r.securityFix),
      generatedAt: new Date(),
    };

    return plan;
  }

  // ============================================================================
  // Visualization
  // ============================================================================

  async renderGraph(skillId: string, options?: VisualizationOptions): Promise<RenderedGraph> {
    const graph = await this.getGraph(skillId);
    if (!graph) {
      throw Errors.notFound('Dependency graph not found');
    }

    const opts: VisualizationOptions = {
      layout: 'FORCE',
      showLabels: true,
      showVersions: false,
      highlightCycles: true,
      highlightCriticalPath: false,
      groupByType: false,
      ...options,
    };

    // Apply filters
    let filteredNodes = [...graph.nodes];
    let filteredEdges = [...graph.edges];

    if (opts.filterTypes) {
      filteredEdges = filteredEdges.filter(e => opts.filterTypes!.includes(e.type));
      const connectedNodeIds = new Set([
        ...filteredEdges.map(e => e.source),
        ...filteredEdges.map(e => e.target),
      ]);
      filteredNodes = filteredNodes.filter(n => connectedNodeIds.has(n.id));
    }

    if (opts.maxDepth && opts.focusNode) {
      const { nodes: depthNodes, edges: depthEdges } = this.filterByDepth(
        filteredNodes,
        filteredEdges,
        opts.focusNode,
        opts.maxDepth
      );
      filteredNodes = depthNodes;
      filteredEdges = depthEdges;
    }

    // Apply layout
    const layoutedNodes = this.applyLayout(filteredNodes, filteredEdges, opts.layout);

    // Find cycles and critical path
    const cycles = await this.detectCircularDependencies(skillId);
    const cycleNodes = new Set(cycles.flatMap(c => c.cycle));

    // Render nodes
    const renderedNodes = layoutedNodes.map(node => ({
      ...node,
      color: NODE_COLORS[node.type],
      size: this.calculateNodeSize(node),
      label: opts.showLabels
        ? opts.showVersions && node.version
          ? `${node.name}@${node.version}`
          : node.name
        : '',
      highlighted: opts.highlightCycles && cycleNodes.has(node.id),
    }));

    // Render edges
    const renderedEdges = filteredEdges.map(edge => ({
      ...edge,
      color: EDGE_COLORS[edge.type],
      width: edge.weight || 1,
      animated: opts.highlightCycles && cycleNodes.has(edge.source) && cycleNodes.has(edge.target),
      curved: filteredEdges.filter(
        e => (e.source === edge.source && e.target === edge.target) ||
             (e.source === edge.target && e.target === edge.source)
      ).length > 1,
    }));

    // Calculate bounds
    const xs = renderedNodes.map(n => n.x || 0);
    const ys = renderedNodes.map(n => n.y || 0);

    return {
      nodes: renderedNodes,
      edges: renderedEdges,
      bounds: {
        minX: Math.min(...xs),
        maxX: Math.max(...xs),
        minY: Math.min(...ys),
        maxY: Math.max(...ys),
      },
      legend: [
        { type: 'SKILL', color: NODE_COLORS.SKILL, description: 'Skill' },
        { type: 'MODULE', color: NODE_COLORS.MODULE, description: 'Module' },
        { type: 'EXTERNAL', color: NODE_COLORS.EXTERNAL, description: 'External Package' },
      ],
    };
  }

  // ============================================================================
  // Private Helpers
  // ============================================================================

  private async buildGraph(
    skillId: string,
    version: string,
    maxDepth: number,
    includeDev: boolean
  ): Promise<{ nodes: GraphNode[]; edges: GraphEdge[] }> {
    const nodes: GraphNode[] = [];
    const edges: GraphEdge[] = [];
    const visited = new Set<string>();

    const processNode = async (
      currentSkillId: string,
      depth: number
    ): Promise<void> => {
      if (depth > maxDepth || visited.has(currentSkillId)) return;
      visited.add(currentSkillId);

      const skill = await prisma.skill.findUnique({
        where: { id: currentSkillId },
        select: { id: true, name: true, slug: true },
      });

      if (!skill) return;

      // Add node
      const node: GraphNode = {
        id: skill.id,
        skillId: skill.id,
        name: skill.name,
        type: 'SKILL',
        version: depth === 0 ? version : undefined,
        inDegree: 0,
        outDegree: 0,
      };
      nodes.push(node);

      // Get dependencies
      const deps = await prisma.skillDependency.findMany({
        where: {
          skillId: currentSkillId,
          ...(includeDev ? {} : { isDev: false }),
        },
      });

      for (const dep of deps) {
        const targetId = dep.dependencySkillId || dep.externalPackage || uuidv4();

        // Add edge
        edges.push({
          id: `${currentSkillId}-${targetId}`,
          source: currentSkillId,
          target: targetId,
          type: dep.type as DependencyType,
        });

        // Process dependency
        if (dep.dependencySkillId) {
          await processNode(dep.dependencySkillId, depth + 1);
        } else if (dep.externalPackage) {
          // Add external package as node if not already present
          if (!nodes.find(n => n.id === targetId)) {
            nodes.push({
              id: targetId,
              name: dep.externalPackage,
              type: 'EXTERNAL',
              version: dep.version || undefined,
              inDegree: 0,
              outDegree: 0,
            });
          }
        }
      }
    };

    await processNode(skillId, 0);

    // Calculate degrees
    for (const edge of edges) {
      const sourceNode = nodes.find(n => n.id === edge.source);
      const targetNode = nodes.find(n => n.id === edge.target);
      if (sourceNode) sourceNode.outDegree++;
      if (targetNode) targetNode.inDegree++;
    }

    return { nodes, edges };
  }

  private calculateMetrics(nodes: GraphNode[], edges: GraphEdge[]): GraphMetrics {
    const nodeCount = nodes.length;
    const edgeCount = edges.length;

    // Calculate max depth (BFS from root nodes)
    let maxDepth = 0;
    const rootNodes = nodes.filter(n => n.inDegree === 0);
    for (const root of rootNodes) {
      const depth = this.calculateDepth(root.id, edges, new Set());
      maxDepth = Math.max(maxDepth, depth);
    }

    // Average degree
    const totalDegree = nodes.reduce((sum, n) => sum + n.inDegree + n.outDegree, 0);
    const avgDegree = nodeCount > 0 ? totalDegree / (2 * nodeCount) : 0;

    // Density
    const maxEdges = nodeCount * (nodeCount - 1);
    const density = maxEdges > 0 ? edgeCount / maxEdges : 0;

    // Component count (simplified - use Union-Find for proper implementation)
    const componentCount = this.countComponents(nodes, edges);

    return {
      nodeCount,
      edgeCount,
      maxDepth,
      avgDegree,
      density,
      cycleCount: 0, // Calculated separately
      componentCount,
      criticalPathLength: maxDepth,
    };
  }

  private calculateDepth(nodeId: string, edges: GraphEdge[], visited: Set<string>): number {
    if (visited.has(nodeId)) return 0;
    visited.add(nodeId);

    const outEdges = edges.filter(e => e.source === nodeId);
    if (outEdges.length === 0) return 0;

    let maxChildDepth = 0;
    for (const edge of outEdges) {
      const childDepth = this.calculateDepth(edge.target, edges, visited);
      maxChildDepth = Math.max(maxChildDepth, childDepth);
    }

    return maxChildDepth + 1;
  }

  private countComponents(nodes: GraphNode[], edges: GraphEdge[]): number {
    const visited = new Set<string>();
    let count = 0;

    const dfs = (nodeId: string): void => {
      if (visited.has(nodeId)) return;
      visited.add(nodeId);

      // Visit connected nodes (both directions)
      for (const edge of edges) {
        if (edge.source === nodeId) dfs(edge.target);
        if (edge.target === nodeId) dfs(edge.source);
      }
    };

    for (const node of nodes) {
      if (!visited.has(node.id)) {
        dfs(node.id);
        count++;
      }
    }

    return count;
  }

  private mapGraph(record: {
    id: string;
    skillId: string;
    version: string;
    nodes: Prisma.JsonValue;
    edges: Prisma.JsonValue;
    nodeCount: number;
    edgeCount: number;
    maxDepth: number;
    status: string;
    analyzedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  }): DependencyGraph {
    return {
      id: record.id,
      skillId: record.skillId,
      version: record.version,
      nodes: (record.nodes as unknown as GraphNode[]) || [],
      edges: (record.edges as unknown as GraphEdge[]) || [],
      status: record.status as DependencyGraph['status'],
      analyzedAt: record.analyzedAt || undefined,
      metrics: {
        nodeCount: record.nodeCount,
        edgeCount: record.edgeCount,
        maxDepth: record.maxDepth,
        avgDegree: 0,
        density: 0,
        cycleCount: 0,
        componentCount: 1,
        criticalPathLength: record.maxDepth,
      },
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }

  private async findAllDependents(
    skillId: string,
    maxDepth: number
  ): Promise<Array<{ skillId: string; skillName: string; version: string; depth: number; path: string[] }>> {
    const results: Array<{ skillId: string; skillName: string; version: string; depth: number; path: string[] }> = [];
    const visited = new Set<string>();

    const search = async (currentId: string, depth: number, path: string[]): Promise<void> => {
      if (depth > maxDepth || visited.has(currentId)) return;
      visited.add(currentId);

      const dependents = await prisma.skillDependency.findMany({
        where: { dependencySkillId: currentId },
        include: {
          skill: {
            select: { id: true, name: true },
          },
        },
      });

      for (const dep of dependents) {
        const newPath = [...path, dep.skill.name];
        results.push({
          skillId: dep.skillId,
          skillName: dep.skill.name,
          version: dep.version || 'latest',
          depth,
          path: newPath,
        });

        await search(dep.skillId, depth + 1, newPath);
      }
    };

    await search(skillId, 1, []);
    return results;
  }

  private assessConflictSeverity(versions: string[]): boolean {
    // Check if versions have incompatible major versions
    const majors = versions.map(v => {
      const match = v.match(/^(\d+)/);
      return match ? parseInt(match[1], 10) : 0;
    });
    return new Set(majors).size > 1;
  }

  private assessCycleSeverity(cycleLength: number): ImpactLevel {
    if (cycleLength <= 2) return 'LOW';
    if (cycleLength <= 4) return 'MEDIUM';
    if (cycleLength <= 6) return 'HIGH';
    return 'CRITICAL';
  }

  private assessRiskLevel(affectedCount: number, breakingCount: number): ImpactLevel {
    const score = affectedCount * 2 + breakingCount * 5;
    if (score <= 5) return 'LOW';
    if (score <= 15) return 'MEDIUM';
    if (score <= 30) return 'HIGH';
    return 'CRITICAL';
  }

  private estimateEffort(
    depth: number,
    changeType: string
  ): 'MINIMAL' | 'MODERATE' | 'SIGNIFICANT' | 'MAJOR' {
    if (changeType === 'REMOVE') return 'MAJOR';
    if (changeType === 'BREAKING_CHANGE') {
      return depth === 1 ? 'SIGNIFICANT' : 'MODERATE';
    }
    return depth === 1 ? 'MINIMAL' : 'MODERATE';
  }

  private async checkVulnerabilities(
    pkg: string,
    version?: string
  ): Promise<Omit<SecurityVulnerability, 'affectedSkills'>[]> {
    // Mock implementation - in production, use npm audit API or Snyk
    return [];
  }

  private async checkForUpdates(
    pkg: string,
    currentVersion?: string
  ): Promise<UpdateRecommendation | null> {
    // Mock implementation - in production, use npm registry API
    return null;
  }

  private filterByDepth(
    nodes: GraphNode[],
    edges: GraphEdge[],
    focusNode: string,
    maxDepth: number
  ): { nodes: GraphNode[]; edges: GraphEdge[] } {
    const included = new Set<string>([focusNode]);
    const queue: Array<{ id: string; depth: number }> = [{ id: focusNode, depth: 0 }];

    while (queue.length > 0) {
      const { id, depth } = queue.shift()!;
      if (depth >= maxDepth) continue;

      // Find connected nodes
      for (const edge of edges) {
        if (edge.source === id && !included.has(edge.target)) {
          included.add(edge.target);
          queue.push({ id: edge.target, depth: depth + 1 });
        }
        if (edge.target === id && !included.has(edge.source)) {
          included.add(edge.source);
          queue.push({ id: edge.source, depth: depth + 1 });
        }
      }
    }

    return {
      nodes: nodes.filter(n => included.has(n.id)),
      edges: edges.filter(e => included.has(e.source) && included.has(e.target)),
    };
  }

  private applyLayout(
    nodes: GraphNode[],
    edges: GraphEdge[],
    layout: VisualizationOptions['layout']
  ): GraphNode[] {
    // Simple layout implementations
    switch (layout) {
      case 'HIERARCHICAL':
        return this.hierarchicalLayout(nodes, edges);
      case 'RADIAL':
        return this.radialLayout(nodes, edges);
      case 'TREE':
        return this.treeLayout(nodes, edges);
      case 'FORCE':
      default:
        return this.forceLayout(nodes, edges);
    }
  }

  private forceLayout(nodes: GraphNode[], edges: GraphEdge[]): GraphNode[] {
    // Simplified force-directed layout
    const positions = new Map<string, { x: number; y: number }>();

    // Initial random positions
    for (const node of nodes) {
      positions.set(node.id, {
        x: Math.random() * 1000,
        y: Math.random() * 1000,
      });
    }

    // Simple force simulation (10 iterations)
    for (let i = 0; i < 10; i++) {
      for (const node of nodes) {
        const pos = positions.get(node.id)!;
        let fx = 0, fy = 0;

        // Repulsion from other nodes
        for (const other of nodes) {
          if (other.id === node.id) continue;
          const otherPos = positions.get(other.id)!;
          const dx = pos.x - otherPos.x;
          const dy = pos.y - otherPos.y;
          const dist = Math.sqrt(dx * dx + dy * dy) || 1;
          fx += (dx / dist) * (100 / dist);
          fy += (dy / dist) * (100 / dist);
        }

        // Attraction through edges
        for (const edge of edges) {
          if (edge.source !== node.id && edge.target !== node.id) continue;
          const otherId = edge.source === node.id ? edge.target : edge.source;
          const otherPos = positions.get(otherId);
          if (!otherPos) continue;
          const dx = otherPos.x - pos.x;
          const dy = otherPos.y - pos.y;
          fx += dx * 0.01;
          fy += dy * 0.01;
        }

        pos.x += fx;
        pos.y += fy;
      }
    }

    return nodes.map(node => ({
      ...node,
      ...positions.get(node.id),
    }));
  }

  private hierarchicalLayout(nodes: GraphNode[], edges: GraphEdge[]): GraphNode[] {
    // Calculate levels based on depth
    const levels = new Map<string, number>();
    const rootNodes = nodes.filter(n => n.inDegree === 0);

    const assignLevel = (nodeId: string, level: number): void => {
      if (levels.has(nodeId) && levels.get(nodeId)! >= level) return;
      levels.set(nodeId, level);

      for (const edge of edges) {
        if (edge.source === nodeId) {
          assignLevel(edge.target, level + 1);
        }
      }
    };

    for (const root of rootNodes) {
      assignLevel(root.id, 0);
    }

    // Position by level
    const levelCounts = new Map<number, number>();
    return nodes.map(node => {
      const level = levels.get(node.id) || 0;
      const count = levelCounts.get(level) || 0;
      levelCounts.set(level, count + 1);

      return {
        ...node,
        x: count * 150,
        y: level * 100,
      };
    });
  }

  private radialLayout(nodes: GraphNode[], _edges: GraphEdge[]): GraphNode[] {
    const centerX = 500;
    const centerY = 500;

    return nodes.map((node, i) => {
      const angle = (2 * Math.PI * i) / nodes.length;
      const radius = 200 + node.outDegree * 20;

      return {
        ...node,
        x: centerX + radius * Math.cos(angle),
        y: centerY + radius * Math.sin(angle),
      };
    });
  }

  private treeLayout(nodes: GraphNode[], edges: GraphEdge[]): GraphNode[] {
    // Similar to hierarchical but with proper tree positioning
    return this.hierarchicalLayout(nodes, edges);
  }

  private calculateNodeSize(node: GraphNode): number {
    const base = 10;
    const degreeBonus = (node.inDegree + node.outDegree) * 2;
    return Math.min(base + degreeBonus, 30);
  }
}

export const dependencyGraphService = new DependencyGraphService();
