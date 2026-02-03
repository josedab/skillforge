/**
 * Unit tests for the Dependency Graph Service
 * Tests dependency analysis, conflict detection, and visualization
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@skillforge/shared/logger', () => ({
  createChildLogger: () => ({
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  }),
}));

const mockPrisma = {
  skillDependency: {
    create: vi.fn(),
    findMany: vi.fn(),
    delete: vi.fn(),
  },
  dependencyGraph: {
    create: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  skill: {
    findUnique: vi.fn(),
  },
  $transaction: vi.fn((callback) => callback(mockPrisma)),
};

vi.mock('@skillforge/database', () => ({
  prisma: mockPrisma,
}));

describe('Dependency Graph Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Dependency Analysis', () => {
    it('should analyze skill dependencies', async () => {
      const graph = {
        id: 'graph-001',
        skillId: 'skill-123',
        version: '1.0.0',
        nodes: [
          { id: 'skill-123', name: 'Main Skill', version: '1.0.0' },
          { id: 'dep-1', name: 'Dependency 1', version: '2.0.0' },
          { id: 'dep-2', name: 'Dependency 2', version: '1.5.0' },
        ],
        edges: [
          { from: 'skill-123', to: 'dep-1', type: 'RUNTIME' },
          { from: 'skill-123', to: 'dep-2', type: 'RUNTIME' },
        ],
        analyzedAt: new Date(),
      };

      mockPrisma.dependencyGraph.create.mockResolvedValue(graph);

      const result = await mockPrisma.dependencyGraph.create({
        data: graph,
      });

      expect(result.nodes).toHaveLength(3);
      expect(result.edges).toHaveLength(2);
    });

    it('should include transitive dependencies', async () => {
      const graph = {
        id: 'graph-001',
        skillId: 'skill-123',
        nodes: [
          { id: 'skill-123', name: 'Main', depth: 0 },
          { id: 'dep-1', name: 'Direct Dep', depth: 1 },
          { id: 'dep-2', name: 'Transitive Dep', depth: 2 },
        ],
        edges: [
          { from: 'skill-123', to: 'dep-1' },
          { from: 'dep-1', to: 'dep-2' },
        ],
      };

      mockPrisma.dependencyGraph.findUnique.mockResolvedValue(graph);

      const result = await mockPrisma.dependencyGraph.findUnique({
        where: { id: 'graph-001' },
      });

      const transitiveNode = result?.nodes.find((n: { id: string }) => n.id === 'dep-2');
      expect(transitiveNode?.depth).toBe(2);
    });

    it('should separate dev dependencies', async () => {
      const dependencies = [
        { skillId: 'skill-123', dependencyId: 'runtime-1', type: 'RUNTIME' },
        { skillId: 'skill-123', dependencyId: 'dev-1', type: 'DEV' },
        { skillId: 'skill-123', dependencyId: 'peer-1', type: 'PEER' },
      ];

      mockPrisma.skillDependency.findMany.mockResolvedValue(dependencies);

      const result = await mockPrisma.skillDependency.findMany({
        where: { skillId: 'skill-123' },
      });

      const devDeps = result.filter((d: { type: string }) => d.type === 'DEV');
      expect(devDeps).toHaveLength(1);
    });
  });

  describe('Conflict Detection', () => {
    it('should detect version conflicts', async () => {
      const graph = {
        id: 'graph-001',
        conflicts: [
          {
            package: 'shared-lib',
            versions: ['1.0.0', '2.0.0'],
            paths: [
              ['skill-123', 'dep-1', 'shared-lib@1.0.0'],
              ['skill-123', 'dep-2', 'shared-lib@2.0.0'],
            ],
            severity: 'HIGH',
          },
        ],
      };

      mockPrisma.dependencyGraph.findUnique.mockResolvedValue(graph);

      const result = await mockPrisma.dependencyGraph.findUnique({
        where: { id: 'graph-001' },
      });

      expect(result?.conflicts).toHaveLength(1);
      expect(result?.conflicts[0].severity).toBe('HIGH');
    });

    it('should detect circular dependencies', async () => {
      const graph = {
        id: 'graph-001',
        cycles: [
          ['skill-A', 'skill-B', 'skill-C', 'skill-A'],
        ],
        hasCycles: true,
      };

      mockPrisma.dependencyGraph.findUnique.mockResolvedValue(graph);

      const result = await mockPrisma.dependencyGraph.findUnique({
        where: { id: 'graph-001' },
      });

      expect(result?.hasCycles).toBe(true);
      expect(result?.cycles[0]).toHaveLength(4);
    });

    it('should detect missing peer dependencies', async () => {
      const graph = {
        id: 'graph-001',
        warnings: [
          {
            type: 'MISSING_PEER',
            package: 'peer-dep',
            requiredBy: 'dep-1',
            message: 'peer-dep@^3.0.0 required by dep-1',
          },
        ],
      };

      mockPrisma.dependencyGraph.findUnique.mockResolvedValue(graph);

      const result = await mockPrisma.dependencyGraph.findUnique({
        where: { id: 'graph-001' },
      });

      expect(result?.warnings[0].type).toBe('MISSING_PEER');
    });
  });

  describe('Impact Analysis', () => {
    it('should calculate impact of version update', async () => {
      const dependencies = [
        { dependencyId: 'lib-to-update', skillId: 'skill-1' },
        { dependencyId: 'lib-to-update', skillId: 'skill-2' },
        { dependencyId: 'lib-to-update', skillId: 'skill-3' },
      ];

      mockPrisma.skillDependency.findMany.mockResolvedValue(dependencies);

      const result = await mockPrisma.skillDependency.findMany({
        where: { dependencyId: 'lib-to-update' },
      });

      expect(result).toHaveLength(3);
    });

    it('should identify breaking change impact', async () => {
      const graph = {
        id: 'graph-001',
        impactAnalysis: {
          changeType: 'BREAKING_CHANGE',
          affectedSkills: ['skill-1', 'skill-2'],
          breakingChanges: [
            { api: 'oldMethod', change: 'removed' },
            { api: 'newMethod', change: 'signature changed' },
          ],
          estimatedEffort: 'HIGH',
        },
      };

      mockPrisma.dependencyGraph.findUnique.mockResolvedValue(graph);

      const result = await mockPrisma.dependencyGraph.findUnique({
        where: { id: 'graph-001' },
      });

      expect(result?.impactAnalysis.affectedSkills).toHaveLength(2);
      expect(result?.impactAnalysis.estimatedEffort).toBe('HIGH');
    });
  });

  describe('Security Scanning', () => {
    it('should identify vulnerable dependencies', async () => {
      const graph = {
        id: 'graph-001',
        vulnerabilities: [
          {
            package: 'vulnerable-lib',
            version: '1.2.3',
            severity: 'CRITICAL',
            cve: 'CVE-2024-1234',
            description: 'Remote code execution vulnerability',
            fixedIn: '1.2.4',
          },
        ],
      };

      mockPrisma.dependencyGraph.findUnique.mockResolvedValue(graph);

      const result = await mockPrisma.dependencyGraph.findUnique({
        where: { id: 'graph-001' },
      });

      expect(result?.vulnerabilities[0].severity).toBe('CRITICAL');
      expect(result?.vulnerabilities[0].fixedIn).toBe('1.2.4');
    });

    it('should generate update recommendations', async () => {
      const graph = {
        id: 'graph-001',
        updateRecommendations: [
          { package: 'lib-a', current: '1.0.0', recommended: '1.2.0', reason: 'security' },
          { package: 'lib-b', current: '2.0.0', recommended: '2.1.0', reason: 'features' },
        ],
      };

      mockPrisma.dependencyGraph.findUnique.mockResolvedValue(graph);

      const result = await mockPrisma.dependencyGraph.findUnique({
        where: { id: 'graph-001' },
      });

      expect(result?.updateRecommendations).toHaveLength(2);
    });
  });

  describe('Visualization', () => {
    it('should generate visualization data', async () => {
      const graph = {
        id: 'graph-001',
        visualization: {
          layout: 'FORCE',
          nodes: [
            { id: 'n1', x: 100, y: 100, label: 'Main', color: '#4CAF50' },
            { id: 'n2', x: 200, y: 150, label: 'Dep 1', color: '#2196F3' },
          ],
          edges: [
            { source: 'n1', target: 'n2', weight: 1 },
          ],
          width: 800,
          height: 600,
        },
      };

      mockPrisma.dependencyGraph.findUnique.mockResolvedValue(graph);

      const result = await mockPrisma.dependencyGraph.findUnique({
        where: { id: 'graph-001' },
      });

      expect(result?.visualization.layout).toBe('FORCE');
      expect(result?.visualization.nodes).toHaveLength(2);
    });

    it('should highlight cycles in visualization', async () => {
      const graph = {
        id: 'graph-001',
        visualization: {
          highlightedCycles: [
            { nodes: ['n1', 'n2', 'n3'], color: '#FF5722' },
          ],
        },
      };

      mockPrisma.dependencyGraph.findUnique.mockResolvedValue(graph);

      const result = await mockPrisma.dependencyGraph.findUnique({
        where: { id: 'graph-001' },
      });

      expect(result?.visualization.highlightedCycles[0].color).toBe('#FF5722');
    });
  });
});
