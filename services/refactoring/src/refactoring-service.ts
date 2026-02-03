import { Prisma } from '@prisma/client';
import { prisma } from '@skillforge/database';
import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';
import { v4 as uuidv4 } from 'uuid';

import {
  RefactoringType,
  SuggestionPriority,
  SuggestionStatus,
  CodeSmellType,
  CodeLocation,
  CodeSmell,
  ComplexityMetrics,
  CodeQualityScore,
  RefactoringSuggestion,
  RefactoringImpact,
  RefactoringAnalysis,
  AnalysisMetrics,
  AnalysisSummary,
  BatchRefactoringRequest,
  BatchRefactoringResult,
  AIAssistantRequest,
  AIAssistantResponse,
  AnalyzeSkillInput,
  ApplySuggestionInput,
  UpdateSuggestionStatusInput,
  CODE_SMELL_INFO,
  REFACTORING_INFO,
} from './types';

const logger = createChildLogger('refactoring-service');

// Thresholds for code smell detection
const THRESHOLDS = {
  longFunction: { lines: 50, params: 5 },
  deepNesting: { depth: 4 },
  cyclomaticComplexity: { warning: 10, critical: 20 },
  duplicateCode: { minLines: 6, similarity: 0.9 },
};

export class RefactoringService {
  // ============================================================================
  // Analysis
  // ============================================================================

  async analyzeSkill(input: AnalyzeSkillInput): Promise<RefactoringAnalysis> {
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

    // Create analysis record
    const analysisRecord = await prisma.refactoringAnalysis.create({
      data: {
        skillId: input.skillId,
        version: skill.versions[0]?.version,
        status: 'ANALYZING',
        totalSmells: 0,
        totalSuggestions: 0,
        qualityScore: 0,
      },
    });

    try {
      const options = input.options || {};

      // Detect code smells
      const codeSmells = options.includeSmellDetection !== false
        ? await this.detectCodeSmells(input.skillId)
        : [];

      // Generate suggestions
      const suggestions = options.includeSuggestions !== false
        ? await this.generateSuggestions(analysisRecord.id, input.skillId, codeSmells, options.minConfidence || 0.7)
        : [];

      // Calculate metrics
      const metrics = options.includeMetrics !== false
        ? await this.calculateMetrics(input.skillId)
        : this.emptyMetrics();

      // Calculate quality score
      const qualityScore = this.calculateQualityScore(codeSmells, metrics);

      // Generate summary
      const summary = this.generateSummary(codeSmells, suggestions, qualityScore);

      // Update analysis record
      await prisma.refactoringAnalysis.update({
        where: { id: analysisRecord.id },
        data: {
          status: 'COMPLETE',
          totalSmells: codeSmells.length,
          totalSuggestions: suggestions.length,
          qualityScore: qualityScore.overall,
          healthGrade: summary.healthGrade,
          topIssues: summary.topIssues,
          technicalDebtHours: summary.technicalDebtHours,
          completedAt: new Date(),
        },
      });

      logger.info({
        skillId: input.skillId,
        smellCount: codeSmells.length,
        suggestionCount: suggestions.length,
        qualityScore: qualityScore.overall,
      }, 'Skill analysis complete');

      return {
        id: analysisRecord.id,
        skillId: input.skillId,
        version: skill.versions[0]?.version,
        status: 'COMPLETE',
        codeSmells,
        suggestions,
        metrics,
        qualityScore,
        summary,
        startedAt: analysisRecord.createdAt,
        completedAt: new Date(),
      };
    } catch (err) {
      await prisma.refactoringAnalysis.update({
        where: { id: analysisRecord.id },
        data: { status: 'FAILED' },
      });

      throw err;
    }
  }

  async getAnalysis(analysisId: string): Promise<RefactoringAnalysis | null> {
    const analysis = await prisma.refactoringAnalysis.findUnique({
      where: { id: analysisId },
      include: {
        suggestions: true,
      },
    });

    if (!analysis) return null;

    return {
      id: analysis.id,
      skillId: analysis.skillId,
      version: analysis.version || undefined,
      status: analysis.status as RefactoringAnalysis['status'],
      codeSmells: [], // Would be stored in separate table in production
      suggestions: analysis.suggestions.map(s => this.mapSuggestion(s)),
      metrics: this.emptyMetrics(),
      qualityScore: {
        overall: analysis.qualityScore,
        readability: 0,
        maintainability: 0,
        testability: 0,
        reliability: 0,
        performance: 0,
      },
      summary: {
        healthGrade: (analysis.healthGrade as AnalysisSummary['healthGrade']) || 'C',
        topIssues: (analysis.topIssues as string[]) || [],
        quickWins: [],
        recommendations: [],
        technicalDebtHours: analysis.technicalDebtHours || 0,
      },
      startedAt: analysis.createdAt,
      completedAt: analysis.completedAt || undefined,
    };
  }

  async getSkillAnalyses(skillId: string, options: { limit?: number } = {}): Promise<RefactoringAnalysis[]> {
    const analyses = await prisma.refactoringAnalysis.findMany({
      where: { skillId },
      take: options.limit || 10,
      orderBy: { createdAt: 'desc' },
      include: { suggestions: true },
    });

    return analyses.map(a => ({
      id: a.id,
      skillId: a.skillId,
      version: a.version || undefined,
      status: a.status as RefactoringAnalysis['status'],
      codeSmells: [],
      suggestions: a.suggestions.map(s => this.mapSuggestion(s)),
      metrics: this.emptyMetrics(),
      qualityScore: {
        overall: a.qualityScore,
        readability: 0,
        maintainability: 0,
        testability: 0,
        reliability: 0,
        performance: 0,
      },
      summary: {
        healthGrade: (a.healthGrade as AnalysisSummary['healthGrade']) || 'C',
        topIssues: (a.topIssues as string[]) || [],
        quickWins: [],
        recommendations: [],
        technicalDebtHours: a.technicalDebtHours || 0,
      },
      startedAt: a.createdAt,
      completedAt: a.completedAt || undefined,
    }));
  }

  // ============================================================================
  // Suggestions
  // ============================================================================

  async getSuggestions(
    analysisId: string,
    options: { status?: SuggestionStatus; priority?: SuggestionPriority; type?: RefactoringType } = {}
  ): Promise<RefactoringSuggestion[]> {
    const where: Prisma.RefactoringSuggestionWhereInput = { analysisId };

    if (options.status) where.status = options.status;
    if (options.priority) where.priority = options.priority;
    if (options.type) where.type = options.type;

    const suggestions = await prisma.refactoringSuggestion.findMany({
      where,
      orderBy: [
        { priority: 'desc' },
        { confidence: 'desc' },
      ],
    });

    return suggestions.map(s => this.mapSuggestion(s));
  }

  async getSuggestion(suggestionId: string): Promise<RefactoringSuggestion | null> {
    const suggestion = await prisma.refactoringSuggestion.findUnique({
      where: { id: suggestionId },
    });

    return suggestion ? this.mapSuggestion(suggestion) : null;
  }

  async updateSuggestionStatus(input: UpdateSuggestionStatusInput): Promise<RefactoringSuggestion> {
    const suggestion = await prisma.refactoringSuggestion.findUnique({
      where: { id: input.suggestionId },
    });

    if (!suggestion) {
      throw Errors.notFound('Suggestion not found');
    }

    const updated = await prisma.refactoringSuggestion.update({
      where: { id: input.suggestionId },
      data: {
        status: input.status,
        reviewedAt: new Date(),
        reviewNotes: input.reason,
      },
    });

    logger.info({
      suggestionId: input.suggestionId,
      status: input.status,
    }, 'Suggestion status updated');

    return this.mapSuggestion(updated);
  }

  // ============================================================================
  // Apply Refactorings
  // ============================================================================

  async applySuggestion(input: ApplySuggestionInput): Promise<{
    success: boolean;
    diff?: string;
    error?: string;
  }> {
    const suggestion = await prisma.refactoringSuggestion.findUnique({
      where: { id: input.suggestionId },
      include: { analysis: true },
    });

    if (!suggestion) {
      throw Errors.notFound('Suggestion not found');
    }

    if (!suggestion.autoApplicable && !input.dryRun) {
      return {
        success: false,
        error: 'This suggestion requires manual review and cannot be auto-applied',
      };
    }

    // In production, this would apply the actual transformation
    const diff = this.generateDiff(suggestion.originalCode, suggestion.suggestedCode);

    if (input.dryRun) {
      return { success: true, diff };
    }

    // Apply the change (mock implementation)
    // In production: parse AST, apply transformation, write file

    await prisma.refactoringSuggestion.update({
      where: { id: input.suggestionId },
      data: {
        status: 'APPLIED',
        appliedAt: new Date(),
      },
    });

    logger.info({
      suggestionId: input.suggestionId,
      type: suggestion.type,
    }, 'Suggestion applied');

    return { success: true, diff };
  }

  async applyBatch(request: BatchRefactoringRequest): Promise<BatchRefactoringResult> {
    const results: BatchRefactoringResult['applied'] = [];

    for (const suggestionId of request.suggestionIds) {
      try {
        const result = await this.applySuggestion({
          suggestionId,
          dryRun: request.dryRun ?? false,
          createBackup: request.createBackup ?? true,
        });

        results.push({
          suggestionId,
          success: result.success,
          error: result.error,
        });
      } catch (err) {
        results.push({
          suggestionId,
          success: false,
          error: err instanceof Error ? err.message : 'Unknown error',
        });
      }
    }

    const totalApplied = results.filter(r => r.success).length;
    const totalFailed = results.filter(r => !r.success).length;

    logger.info({
      analysisId: request.analysisId,
      totalApplied,
      totalFailed,
    }, 'Batch refactoring complete');

    return {
      requestId: uuidv4(),
      analysisId: request.analysisId,
      applied: results,
      totalApplied,
      totalFailed,
    };
  }

  // ============================================================================
  // AI Assistant
  // ============================================================================

  async askAssistant(request: AIAssistantRequest): Promise<AIAssistantResponse> {
    // In production, this would call an LLM API
    // For now, provide pattern-based responses

    const query = request.query.toLowerCase();
    let answer = '';
    const suggestions: RefactoringSuggestion[] = [];
    const codeExamples: AIAssistantResponse['codeExamples'] = [];

    if (query.includes('optimize') || query.includes('performance')) {
      answer = 'To optimize this code, consider:\n1. Caching expensive computations\n2. Using memoization for repeated function calls\n3. Avoiding unnecessary object creation in loops';
      codeExamples.push({
        description: 'Memoization pattern',
        code: `const memoize = (fn) => {
  const cache = new Map();
  return (...args) => {
    const key = JSON.stringify(args);
    if (!cache.has(key)) {
      cache.set(key, fn(...args));
    }
    return cache.get(key);
  };
};`,
        language: 'typescript',
      });
    } else if (query.includes('clean') || query.includes('refactor')) {
      answer = 'Key refactoring suggestions:\n1. Extract long functions into smaller, focused units\n2. Remove duplicate code by creating reusable helpers\n3. Use meaningful names that describe intent';
    } else if (query.includes('type') || query.includes('typescript')) {
      answer = 'To improve type safety:\n1. Avoid `any` type - use `unknown` for truly unknown values\n2. Use discriminated unions for complex state\n3. Enable strict mode in tsconfig';
      codeExamples.push({
        description: 'Discriminated union pattern',
        code: `type Result<T> = 
  | { success: true; data: T }
  | { success: false; error: string };

function handleResult<T>(result: Result<T>) {
  if (result.success) {
    return result.data; // TypeScript knows data exists
  }
  throw new Error(result.error);
}`,
        language: 'typescript',
      });
    } else {
      answer = `I can help you with:
- Code optimization and performance improvements
- Refactoring suggestions and best practices
- Type safety and TypeScript patterns
- Error handling strategies
- Test coverage improvements

Please provide more specific context about what you'd like to improve.`;
    }

    return {
      answer,
      suggestions,
      codeExamples,
      references: [
        { title: 'Refactoring: Improving the Design of Existing Code', url: 'https://refactoring.guru/' },
        { title: 'Clean Code Guidelines', url: 'https://clean-code-developer.com/' },
      ],
    };
  }

  // ============================================================================
  // Private Helpers - Code Smell Detection
  // ============================================================================

  private async detectCodeSmells(skillId: string): Promise<CodeSmell[]> {
    const smells: CodeSmell[] = [];

    // In production, this would:
    // 1. Fetch skill source code
    // 2. Parse into AST
    // 3. Run smell detectors

    // Mock detection for demonstration
    const mockSmells: CodeSmell[] = [
      {
        type: 'LONG_FUNCTION',
        severity: 'MEDIUM',
        location: { file: 'src/index.ts', startLine: 50, endLine: 150 },
        description: 'Function `processData` has 100 lines, consider extracting helper functions',
        affectedCode: '// ... function content ...',
        metrics: { lines: 100, complexity: 15 },
      },
      {
        type: 'DEEP_NESTING',
        severity: 'HIGH',
        location: { file: 'src/handlers.ts', startLine: 25, endLine: 60 },
        description: 'Code has 5 levels of nesting, making it hard to follow',
        affectedCode: '// ... nested conditionals ...',
        metrics: { depth: 5 },
      },
    ];

    return mockSmells;
  }

  private async generateSuggestions(
    analysisId: string,
    skillId: string,
    smells: CodeSmell[],
    minConfidence: number
  ): Promise<RefactoringSuggestion[]> {
    const suggestions: RefactoringSuggestion[] = [];

    for (const smell of smells) {
      const smellInfo = CODE_SMELL_INFO[smell.type];
      const refactoringType = smellInfo.refactoring[0];

      const suggestion: Omit<RefactoringSuggestion, 'id' | 'createdAt' | 'updatedAt'> = {
        analysisId,
        type: refactoringType,
        priority: smell.severity,
        status: 'PENDING',
        title: `${REFACTORING_INFO[refactoringType].name} to fix ${smellInfo.name}`,
        description: smell.description,
        rationale: `This refactoring will improve code ${
          refactoringType === 'EXTRACT_FUNCTION' ? 'readability and maintainability' :
          refactoringType === 'SIMPLIFY_CONDITIONAL' ? 'complexity' :
          'quality'
        }`,
        location: smell.location,
        originalCode: smell.affectedCode,
        suggestedCode: this.generateSuggestedCode(refactoringType, smell.affectedCode),
        impact: {
          complexity: 'REDUCES',
          readability: 'IMPROVES',
          performance: 'NEUTRAL',
          testCoverage: 'IMPROVES',
          breakingChange: false,
          affectedFiles: [smell.location.file],
          estimatedEffort: this.estimateEffort(refactoringType),
        },
        relatedSmells: [smell.type],
        confidence: 0.85,
        autoApplicable: refactoringType !== 'CHANGE_SIGNATURE',
      };

      // Store in database
      const created = await prisma.refactoringSuggestion.create({
        data: {
          analysisId,
          type: suggestion.type,
          priority: suggestion.priority,
          status: suggestion.status,
          title: suggestion.title,
          description: suggestion.description,
          rationale: suggestion.rationale,
          file: suggestion.location.file,
          startLine: suggestion.location.startLine,
          endLine: suggestion.location.endLine,
          originalCode: suggestion.originalCode,
          suggestedCode: suggestion.suggestedCode,
          confidence: suggestion.confidence,
          autoApplicable: suggestion.autoApplicable,
          impact: suggestion.impact as unknown as Prisma.JsonObject,
        },
      });

      suggestions.push(this.mapSuggestion(created));
    }

    return suggestions;
  }

  private generateSuggestedCode(type: RefactoringType, originalCode: string): string {
    // In production, use AST transformation
    // For now, return placeholder
    return `// Refactored using ${REFACTORING_INFO[type].name}\n${originalCode}`;
  }

  private estimateEffort(type: RefactoringType): RefactoringImpact['estimatedEffort'] {
    const trivialRefactorings: RefactoringType[] = ['RENAME', 'INLINE_VARIABLE', 'EXTRACT_VARIABLE'];
    const smallRefactorings: RefactoringType[] = ['EXTRACT_FUNCTION', 'INLINE_FUNCTION', 'MODERNIZE_SYNTAX'];
    const mediumRefactorings: RefactoringType[] = ['MOVE_FUNCTION', 'SIMPLIFY_CONDITIONAL', 'CONVERT_TO_ASYNC'];

    if (trivialRefactorings.includes(type)) return 'TRIVIAL';
    if (smallRefactorings.includes(type)) return 'SMALL';
    if (mediumRefactorings.includes(type)) return 'MEDIUM';
    return 'LARGE';
  }

  // ============================================================================
  // Private Helpers - Metrics
  // ============================================================================

  private async calculateMetrics(skillId: string): Promise<AnalysisMetrics> {
    // In production, analyze actual code
    return {
      filesAnalyzed: 10,
      linesAnalyzed: 1500,
      functionsAnalyzed: 45,
      smellsFound: 8,
      suggestionsGenerated: 8,
      avgComplexity: 8.5,
      avgMaintainability: 72,
    };
  }

  private emptyMetrics(): AnalysisMetrics {
    return {
      filesAnalyzed: 0,
      linesAnalyzed: 0,
      functionsAnalyzed: 0,
      smellsFound: 0,
      suggestionsGenerated: 0,
      avgComplexity: 0,
      avgMaintainability: 0,
    };
  }

  private calculateQualityScore(smells: CodeSmell[], metrics: AnalysisMetrics): CodeQualityScore {
    // Calculate scores based on smells and metrics
    const baseScore = 100;
    const smellPenalty = smells.reduce((sum, s) => {
      const penalty = s.severity === 'CRITICAL' ? 15 :
                     s.severity === 'HIGH' ? 10 :
                     s.severity === 'MEDIUM' ? 5 : 2;
      return sum + penalty;
    }, 0);

    const overall = Math.max(0, Math.min(100, baseScore - smellPenalty));

    return {
      overall,
      readability: Math.min(100, overall + 5),
      maintainability: metrics.avgMaintainability || overall,
      testability: overall - 5,
      reliability: overall,
      performance: overall + 3,
    };
  }

  private generateSummary(
    smells: CodeSmell[],
    suggestions: RefactoringSuggestion[],
    qualityScore: CodeQualityScore
  ): AnalysisSummary {
    // Determine health grade
    let healthGrade: AnalysisSummary['healthGrade'] = 'A';
    if (qualityScore.overall < 90) healthGrade = 'B';
    if (qualityScore.overall < 75) healthGrade = 'C';
    if (qualityScore.overall < 60) healthGrade = 'D';
    if (qualityScore.overall < 40) healthGrade = 'F';

    // Top issues
    const criticalSmells = smells.filter(s => s.severity === 'CRITICAL' || s.severity === 'HIGH');
    const topIssues = criticalSmells.slice(0, 3).map(s => CODE_SMELL_INFO[s.type].name);

    // Quick wins (easy to fix, high impact)
    const quickWins = suggestions
      .filter(s => s.autoApplicable && s.impact.estimatedEffort === 'TRIVIAL')
      .slice(0, 3)
      .map(s => s.title);

    // Technical debt estimation (rough: 15 min per smell, 30 min per suggestion)
    const technicalDebtMinutes = smells.length * 15 + suggestions.length * 30;
    const technicalDebtHours = Math.round(technicalDebtMinutes / 60 * 10) / 10;

    return {
      healthGrade,
      topIssues,
      quickWins,
      recommendations: [
        'Start by addressing high-priority issues',
        'Use auto-apply for trivial refactorings',
        'Review suggestions before applying breaking changes',
      ],
      technicalDebtHours,
    };
  }

  // ============================================================================
  // Private Helpers - Mapping
  // ============================================================================

  private mapSuggestion(record: {
    id: string;
    analysisId: string;
    type: string;
    priority: string;
    status: string;
    title: string;
    description: string;
    rationale: string;
    file: string;
    startLine: number;
    endLine: number;
    startColumn: number | null;
    endColumn: number | null;
    originalCode: string;
    suggestedCode: string;
    diff: string | null;
    confidence: number;
    autoApplicable: boolean;
    impact: Prisma.JsonValue;
    createdAt: Date;
    updatedAt: Date;
  }): RefactoringSuggestion {
    return {
      id: record.id,
      analysisId: record.analysisId,
      type: record.type as RefactoringType,
      priority: record.priority as SuggestionPriority,
      status: record.status as SuggestionStatus,
      title: record.title,
      description: record.description,
      rationale: record.rationale,
      location: {
        file: record.file,
        startLine: record.startLine,
        endLine: record.endLine,
        startColumn: record.startColumn || undefined,
        endColumn: record.endColumn || undefined,
      },
      originalCode: record.originalCode,
      suggestedCode: record.suggestedCode,
      diff: record.diff || undefined,
      impact: record.impact as unknown as RefactoringImpact,
      confidence: record.confidence,
      autoApplicable: record.autoApplicable,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }

  private generateDiff(original: string, suggested: string): string {
    // Simple diff representation
    const originalLines = original.split('\n');
    const suggestedLines = suggested.split('\n');

    let diff = '';
    for (const line of originalLines) {
      diff += `- ${line}\n`;
    }
    for (const line of suggestedLines) {
      diff += `+ ${line}\n`;
    }

    return diff;
  }
}

export const refactoringService = new RefactoringService();
