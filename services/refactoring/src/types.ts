import { z } from 'zod';

// ============================================================================
// Enums
// ============================================================================

export type RefactoringType = 
  | 'RENAME'
  | 'EXTRACT_FUNCTION'
  | 'EXTRACT_VARIABLE'
  | 'INLINE_FUNCTION'
  | 'INLINE_VARIABLE'
  | 'MOVE_FUNCTION'
  | 'MOVE_VARIABLE'
  | 'CHANGE_SIGNATURE'
  | 'EXTRACT_INTERFACE'
  | 'CONVERT_TO_ASYNC'
  | 'SIMPLIFY_CONDITIONAL'
  | 'REMOVE_DEAD_CODE'
  | 'MODERNIZE_SYNTAX'
  | 'FIX_ANTIPATTERN'
  | 'OPTIMIZE_PERFORMANCE'
  | 'IMPROVE_TYPES';

export type SuggestionPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type SuggestionStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'APPLIED' | 'DEFERRED';
export type AnalysisStatus = 'PENDING' | 'ANALYZING' | 'COMPLETE' | 'FAILED';
export type CodeSmellType = 
  | 'LONG_FUNCTION'
  | 'DEEP_NESTING'
  | 'DUPLICATE_CODE'
  | 'GOD_OBJECT'
  | 'FEATURE_ENVY'
  | 'DATA_CLUMP'
  | 'PRIMITIVE_OBSESSION'
  | 'SWITCH_STATEMENT'
  | 'PARALLEL_INHERITANCE'
  | 'LAZY_CLASS'
  | 'SPECULATIVE_GENERALITY'
  | 'TEMPORARY_FIELD'
  | 'MESSAGE_CHAIN'
  | 'MIDDLE_MAN'
  | 'INAPPROPRIATE_INTIMACY';

// ============================================================================
// Code Analysis
// ============================================================================

export interface CodeLocation {
  file: string;
  startLine: number;
  endLine: number;
  startColumn?: number;
  endColumn?: number;
}

export interface CodeSmell {
  type: CodeSmellType;
  severity: SuggestionPriority;
  location: CodeLocation;
  description: string;
  affectedCode: string;
  metrics?: Record<string, number>;
}

export interface ComplexityMetrics {
  cyclomaticComplexity: number;
  cognitiveComplexity: number;
  maintainabilityIndex: number;
  linesOfCode: number;
  commentRatio: number;
  parameterCount?: number;
  nestingDepth: number;
}

export interface CodeQualityScore {
  overall: number; // 0-100
  readability: number;
  maintainability: number;
  testability: number;
  reliability: number;
  performance: number;
}

// ============================================================================
// Refactoring Suggestions
// ============================================================================

export interface RefactoringSuggestion {
  id: string;
  analysisId: string;
  type: RefactoringType;
  priority: SuggestionPriority;
  status: SuggestionStatus;
  title: string;
  description: string;
  rationale: string;
  location: CodeLocation;
  originalCode: string;
  suggestedCode: string;
  diff?: string;
  impact: RefactoringImpact;
  relatedSmells?: CodeSmellType[];
  confidence: number; // 0-1
  autoApplicable: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface RefactoringImpact {
  complexity: 'REDUCES' | 'NEUTRAL' | 'INCREASES';
  readability: 'IMPROVES' | 'NEUTRAL' | 'DEGRADES';
  performance: 'IMPROVES' | 'NEUTRAL' | 'DEGRADES';
  testCoverage: 'IMPROVES' | 'NEUTRAL' | 'DEGRADES';
  breakingChange: boolean;
  affectedFiles: string[];
  estimatedEffort: 'TRIVIAL' | 'SMALL' | 'MEDIUM' | 'LARGE';
}

// ============================================================================
// Analysis Results
// ============================================================================

export interface RefactoringAnalysis {
  id: string;
  skillId: string;
  version?: string;
  status: AnalysisStatus;
  codeSmells: CodeSmell[];
  suggestions: RefactoringSuggestion[];
  metrics: AnalysisMetrics;
  qualityScore: CodeQualityScore;
  summary: AnalysisSummary;
  startedAt: Date;
  completedAt?: Date;
}

export interface AnalysisMetrics {
  filesAnalyzed: number;
  linesAnalyzed: number;
  functionsAnalyzed: number;
  smellsFound: number;
  suggestionsGenerated: number;
  avgComplexity: number;
  avgMaintainability: number;
}

export interface AnalysisSummary {
  healthGrade: 'A' | 'B' | 'C' | 'D' | 'F';
  topIssues: string[];
  quickWins: string[];
  recommendations: string[];
  technicalDebtHours: number;
}

// ============================================================================
// Batch Operations
// ============================================================================

export interface BatchRefactoringRequest {
  analysisId: string;
  suggestionIds: string[];
  dryRun?: boolean;
  createBackup?: boolean;
}

export interface BatchRefactoringResult {
  requestId: string;
  analysisId: string;
  applied: Array<{
    suggestionId: string;
    success: boolean;
    error?: string;
  }>;
  totalApplied: number;
  totalFailed: number;
  backupPath?: string;
  diff?: string;
}

// ============================================================================
// AI Assistant
// ============================================================================

export interface AIAssistantRequest {
  skillId: string;
  query: string;
  context?: {
    file?: string;
    selection?: string;
    errorMessage?: string;
  };
}

export interface AIAssistantResponse {
  answer: string;
  suggestions?: RefactoringSuggestion[];
  codeExamples?: Array<{
    description: string;
    code: string;
    language: string;
  }>;
  references?: Array<{
    title: string;
    url: string;
  }>;
}

// ============================================================================
// Patterns & Rules
// ============================================================================

export interface RefactoringPattern {
  id: string;
  name: string;
  description: string;
  type: RefactoringType;
  detectPattern: string; // Regex or AST pattern
  transformTemplate: string;
  examples: Array<{
    before: string;
    after: string;
  }>;
  tags: string[];
  enabled: boolean;
}

export interface CustomRule {
  id: string;
  organizationId?: string;
  name: string;
  description: string;
  type: 'SMELL_DETECTOR' | 'REFACTORING_SUGGESTION' | 'STYLE_CHECK';
  pattern: string;
  severity: SuggestionPriority;
  message: string;
  suggestion?: string;
  enabled: boolean;
}

// ============================================================================
// Input Schemas
// ============================================================================

export const AnalyzeSkillInputSchema = z.object({
  skillId: z.string(),
  version: z.string().optional(),
  options: z.object({
    includeSmellDetection: z.boolean().default(true),
    includeSuggestions: z.boolean().default(true),
    includeMetrics: z.boolean().default(true),
    minConfidence: z.number().min(0).max(1).default(0.7),
    types: z.array(z.string()).optional(),
    excludeFiles: z.array(z.string()).optional(),
    maxSuggestions: z.number().min(1).max(100).default(50),
  }).optional(),
});
export type AnalyzeSkillInput = z.infer<typeof AnalyzeSkillInputSchema>;

export const ApplySuggestionInputSchema = z.object({
  suggestionId: z.string(),
  dryRun: z.boolean().default(false),
  createBackup: z.boolean().default(true),
});
export type ApplySuggestionInput = z.infer<typeof ApplySuggestionInputSchema>;

export const UpdateSuggestionStatusInputSchema = z.object({
  suggestionId: z.string(),
  status: z.enum(['ACCEPTED', 'REJECTED', 'DEFERRED']),
  reason: z.string().optional(),
});
export type UpdateSuggestionStatusInput = z.infer<typeof UpdateSuggestionStatusInputSchema>;

export const AskAssistantInputSchema = z.object({
  skillId: z.string(),
  query: z.string().min(1).max(2000),
  context: z.object({
    file: z.string().optional(),
    selection: z.string().optional(),
    errorMessage: z.string().optional(),
  }).optional(),
});
export type AskAssistantInput = z.infer<typeof AskAssistantInputSchema>;

// ============================================================================
// Code Smell Descriptions
// ============================================================================

export const CODE_SMELL_INFO: Record<CodeSmellType, { name: string; description: string; refactoring: RefactoringType[] }> = {
  LONG_FUNCTION: {
    name: 'Long Function',
    description: 'A function that has grown too large and does too many things',
    refactoring: ['EXTRACT_FUNCTION'],
  },
  DEEP_NESTING: {
    name: 'Deep Nesting',
    description: 'Code with too many levels of nesting, making it hard to follow',
    refactoring: ['EXTRACT_FUNCTION', 'SIMPLIFY_CONDITIONAL'],
  },
  DUPLICATE_CODE: {
    name: 'Duplicate Code',
    description: 'The same code structure appears in multiple places',
    refactoring: ['EXTRACT_FUNCTION', 'EXTRACT_VARIABLE'],
  },
  GOD_OBJECT: {
    name: 'God Object',
    description: 'A class that knows too much or does too much',
    refactoring: ['MOVE_FUNCTION', 'EXTRACT_INTERFACE'],
  },
  FEATURE_ENVY: {
    name: 'Feature Envy',
    description: 'A method that uses another class more than its own',
    refactoring: ['MOVE_FUNCTION'],
  },
  DATA_CLUMP: {
    name: 'Data Clump',
    description: 'Groups of data that are often used together',
    refactoring: ['EXTRACT_INTERFACE'],
  },
  PRIMITIVE_OBSESSION: {
    name: 'Primitive Obsession',
    description: 'Using primitive types instead of small objects',
    refactoring: ['EXTRACT_INTERFACE', 'IMPROVE_TYPES'],
  },
  SWITCH_STATEMENT: {
    name: 'Switch Statement',
    description: 'Complex switch/case blocks that could be polymorphic',
    refactoring: ['SIMPLIFY_CONDITIONAL'],
  },
  PARALLEL_INHERITANCE: {
    name: 'Parallel Inheritance',
    description: 'Creating a subclass in one hierarchy requires a subclass in another',
    refactoring: ['MOVE_FUNCTION'],
  },
  LAZY_CLASS: {
    name: 'Lazy Class',
    description: 'A class that does too little to justify its existence',
    refactoring: ['INLINE_FUNCTION', 'REMOVE_DEAD_CODE'],
  },
  SPECULATIVE_GENERALITY: {
    name: 'Speculative Generality',
    description: 'Code created "just in case" but never used',
    refactoring: ['REMOVE_DEAD_CODE', 'INLINE_FUNCTION'],
  },
  TEMPORARY_FIELD: {
    name: 'Temporary Field',
    description: 'An object field that is only set in certain circumstances',
    refactoring: ['EXTRACT_INTERFACE'],
  },
  MESSAGE_CHAIN: {
    name: 'Message Chain',
    description: 'Long chains of method calls (a.b().c().d())',
    refactoring: ['EXTRACT_FUNCTION', 'EXTRACT_VARIABLE'],
  },
  MIDDLE_MAN: {
    name: 'Middle Man',
    description: 'A class that delegates most of its work to others',
    refactoring: ['INLINE_FUNCTION', 'REMOVE_DEAD_CODE'],
  },
  INAPPROPRIATE_INTIMACY: {
    name: 'Inappropriate Intimacy',
    description: 'Classes that know too much about each other\'s internals',
    refactoring: ['MOVE_FUNCTION', 'EXTRACT_INTERFACE'],
  },
};

// ============================================================================
// Refactoring Type Info
// ============================================================================

export const REFACTORING_INFO: Record<RefactoringType, { name: string; description: string }> = {
  RENAME: { name: 'Rename', description: 'Change the name of a symbol for clarity' },
  EXTRACT_FUNCTION: { name: 'Extract Function', description: 'Create a new function from selected code' },
  EXTRACT_VARIABLE: { name: 'Extract Variable', description: 'Create a variable for a repeated expression' },
  INLINE_FUNCTION: { name: 'Inline Function', description: 'Replace function call with function body' },
  INLINE_VARIABLE: { name: 'Inline Variable', description: 'Replace variable with its value' },
  MOVE_FUNCTION: { name: 'Move Function', description: 'Move a function to a more appropriate location' },
  MOVE_VARIABLE: { name: 'Move Variable', description: 'Move a variable to a more appropriate scope' },
  CHANGE_SIGNATURE: { name: 'Change Signature', description: 'Modify function parameters or return type' },
  EXTRACT_INTERFACE: { name: 'Extract Interface', description: 'Create an interface from class methods' },
  CONVERT_TO_ASYNC: { name: 'Convert to Async', description: 'Convert synchronous code to async/await' },
  SIMPLIFY_CONDITIONAL: { name: 'Simplify Conditional', description: 'Reduce complexity of conditionals' },
  REMOVE_DEAD_CODE: { name: 'Remove Dead Code', description: 'Delete unreachable or unused code' },
  MODERNIZE_SYNTAX: { name: 'Modernize Syntax', description: 'Update to newer language features' },
  FIX_ANTIPATTERN: { name: 'Fix Anti-pattern', description: 'Replace problematic patterns with better alternatives' },
  OPTIMIZE_PERFORMANCE: { name: 'Optimize Performance', description: 'Improve code efficiency' },
  IMPROVE_TYPES: { name: 'Improve Types', description: 'Add or refine type annotations' },
};
