import { z } from 'zod';

// ============================================================================
// Enums
// ============================================================================

export type DependencyType = 'IMPORT' | 'EXTENDS' | 'IMPLEMENTS' | 'USES' | 'CONFIGURES' | 'OPTIONAL';
export type NodeType = 'SKILL' | 'MODULE' | 'FUNCTION' | 'CONFIG' | 'EXTERNAL';
export type AnalysisStatus = 'PENDING' | 'ANALYZING' | 'COMPLETE' | 'FAILED';
export type ImpactLevel = 'NONE' | 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

// ============================================================================
// Graph Nodes
// ============================================================================

export interface GraphNode {
  id: string;
  skillId?: string;
  name: string;
  type: NodeType;
  version?: string;
  path?: string;
  metadata?: Record<string, unknown>;
  // Layout
  x?: number;
  y?: number;
  // Stats
  inDegree: number;
  outDegree: number;
  pageRank?: number;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  type: DependencyType;
  weight?: number;
  metadata?: Record<string, unknown>;
}

// ============================================================================
// Dependency Graph
// ============================================================================

export interface DependencyGraph {
  id: string;
  skillId: string;
  version: string;
  nodes: GraphNode[];
  edges: GraphEdge[];
  status: AnalysisStatus;
  analyzedAt?: Date;
  metrics: GraphMetrics;
  createdAt: Date;
  updatedAt: Date;
}

export interface GraphMetrics {
  nodeCount: number;
  edgeCount: number;
  maxDepth: number;
  avgDegree: number;
  density: number;
  cycleCount: number;
  componentCount: number;
  criticalPathLength: number;
}

// ============================================================================
// Dependency Analysis
// ============================================================================

export interface SkillDependency {
  id: string;
  skillId: string;
  dependencySkillId?: string;
  externalPackage?: string;
  type: DependencyType;
  version?: string;
  versionConstraint?: string;
  isOptional: boolean;
  isDev: boolean;
  resolutionPath?: string[];
  createdAt: Date;
}

export interface DependencyConflict {
  package: string;
  requiredVersions: Array<{
    skillId: string;
    skillName: string;
    version: string;
  }>;
  resolvedVersion?: string;
  severity: 'WARNING' | 'ERROR';
  message: string;
}

export interface CircularDependency {
  cycle: string[];
  skillNames: string[];
  severity: ImpactLevel;
}

// ============================================================================
// Impact Analysis
// ============================================================================

export interface ImpactAnalysis {
  id: string;
  skillId: string;
  targetVersion?: string;
  impactedSkills: ImpactedSkill[];
  totalAffected: number;
  directlyAffected: number;
  transitivelyAffected: number;
  breakingChanges: BreakingChange[];
  riskLevel: ImpactLevel;
  analyzedAt: Date;
}

export interface ImpactedSkill {
  skillId: string;
  skillName: string;
  version: string;
  impactType: 'DIRECT' | 'TRANSITIVE';
  depth: number;
  pathFromSource: string[];
  breakingChangeCount: number;
  estimatedEffort: 'MINIMAL' | 'MODERATE' | 'SIGNIFICANT' | 'MAJOR';
}

export interface BreakingChange {
  type: 'API_REMOVED' | 'API_CHANGED' | 'TYPE_CHANGED' | 'BEHAVIOR_CHANGED' | 'CONFIG_CHANGED';
  path: string;
  description: string;
  migration?: string;
  affectedSkills: string[];
}

// ============================================================================
// Security Analysis
// ============================================================================

export interface SecurityVulnerability {
  id: string;
  package: string;
  currentVersion: string;
  patchedVersion?: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  cveId?: string;
  title: string;
  description: string;
  affectedSkills: string[];
  url?: string;
}

export interface SecurityReport {
  skillId: string;
  vulnerabilities: SecurityVulnerability[];
  totalVulnerabilities: number;
  criticalCount: number;
  highCount: number;
  mediumCount: number;
  lowCount: number;
  lastScannedAt: Date;
}

// ============================================================================
// Update Analysis
// ============================================================================

export interface UpdateRecommendation {
  package: string;
  currentVersion: string;
  latestVersion: string;
  recommendedVersion: string;
  updateType: 'PATCH' | 'MINOR' | 'MAJOR';
  breakingChanges: boolean;
  securityFix: boolean;
  changelog?: string;
  releaseDate?: Date;
}

export interface UpdatePlan {
  skillId: string;
  recommendations: UpdateRecommendation[];
  safeUpdates: UpdateRecommendation[];
  breakingUpdates: UpdateRecommendation[];
  securityUpdates: UpdateRecommendation[];
  generatedAt: Date;
}

// ============================================================================
// Visualization
// ============================================================================

export interface VisualizationOptions {
  layout: 'FORCE' | 'HIERARCHICAL' | 'RADIAL' | 'TREE';
  showLabels: boolean;
  showVersions: boolean;
  highlightCycles: boolean;
  highlightCriticalPath: boolean;
  groupByType: boolean;
  filterTypes?: DependencyType[];
  maxDepth?: number;
  focusNode?: string;
}

export interface RenderedGraph {
  nodes: Array<GraphNode & { 
    color: string; 
    size: number; 
    label: string;
    highlighted: boolean;
  }>;
  edges: Array<GraphEdge & { 
    color: string; 
    width: number; 
    animated: boolean;
    curved: boolean;
  }>;
  bounds: { minX: number; maxX: number; minY: number; maxY: number };
  legend: Array<{ type: string; color: string; description: string }>;
}

// ============================================================================
// Input Schemas
// ============================================================================

export const AnalyzeDependenciesInputSchema = z.object({
  skillId: z.string(),
  version: z.string().optional(),
  includeDevDependencies: z.boolean().default(false),
  maxDepth: z.number().min(1).max(20).default(10),
});
export type AnalyzeDependenciesInput = z.infer<typeof AnalyzeDependenciesInputSchema>;

export const ImpactAnalysisInputSchema = z.object({
  skillId: z.string(),
  changeType: z.enum(['UPDATE', 'DEPRECATE', 'REMOVE', 'BREAKING_CHANGE']),
  targetVersion: z.string().optional(),
  changedApis: z.array(z.string()).optional(),
});
export type ImpactAnalysisInput = z.infer<typeof ImpactAnalysisInputSchema>;

export const SecurityScanInputSchema = z.object({
  skillId: z.string(),
  includeTransitive: z.boolean().default(true),
});
export type SecurityScanInput = z.infer<typeof SecurityScanInputSchema>;

export const VisualizationInputSchema = z.object({
  skillId: z.string(),
  options: z.object({
    layout: z.enum(['FORCE', 'HIERARCHICAL', 'RADIAL', 'TREE']).default('FORCE'),
    showLabels: z.boolean().default(true),
    showVersions: z.boolean().default(false),
    highlightCycles: z.boolean().default(true),
    highlightCriticalPath: z.boolean().default(false),
    groupByType: z.boolean().default(false),
    filterTypes: z.array(z.enum(['IMPORT', 'EXTENDS', 'IMPLEMENTS', 'USES', 'CONFIGURES', 'OPTIONAL'])).optional(),
    maxDepth: z.number().min(1).max(20).optional(),
    focusNode: z.string().optional(),
  }).optional(),
});
export type VisualizationInput = z.infer<typeof VisualizationInputSchema>;

// ============================================================================
// Color Schemes
// ============================================================================

export const NODE_COLORS: Record<NodeType, string> = {
  SKILL: '#3B82F6',      // Blue
  MODULE: '#10B981',     // Green
  FUNCTION: '#8B5CF6',   // Purple
  CONFIG: '#F59E0B',     // Amber
  EXTERNAL: '#6B7280',   // Gray
};

export const EDGE_COLORS: Record<DependencyType, string> = {
  IMPORT: '#3B82F6',     // Blue
  EXTENDS: '#10B981',    // Green
  IMPLEMENTS: '#8B5CF6', // Purple
  USES: '#6B7280',       // Gray
  CONFIGURES: '#F59E0B', // Amber
  OPTIONAL: '#9CA3AF',   // Light gray
};

export const SEVERITY_COLORS = {
  LOW: '#10B981',
  MEDIUM: '#F59E0B',
  HIGH: '#EF4444',
  CRITICAL: '#DC2626',
};
