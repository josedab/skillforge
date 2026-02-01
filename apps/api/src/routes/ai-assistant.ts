import { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { prisma } from '@skillforge/database';
import { authenticate } from '../middleware/auth';

// Schema for skill generation
const generateSkillSchema = z.object({
  description: z.string().min(10).max(1000),
  category: z.string().optional(),
  language: z.enum(['typescript', 'javascript', 'python']).default('typescript'),
  capabilities: z.array(z.string()).optional(),
});

// Schema for description improvement
const improveDescriptionSchema = z.object({
  currentDescription: z.string().min(1),
  skillName: z.string().optional(),
  targetAudience: z.string().optional(),
});

// Schema for test generation
const generateTestsSchema = z.object({
  skillName: z.string(),
  skillCode: z.string().optional(),
  testFramework: z.enum(['jest', 'vitest', 'mocha', 'pytest']).default('vitest'),
});

// Schema for code review
const codeReviewSchema = z.object({
  code: z.string().min(1),
  language: z.string().default('typescript'),
  context: z.string().optional(),
});

export async function aiAssistantRoutes(app: FastifyInstance): Promise<void> {
  // Generate skill scaffold from description
  app.post('/generate-skill', {
    preHandler: authenticate,
    schema: {
      description: 'Generate a skill scaffold from a natural language description',
      tags: ['AI Assistant'],
      body: {
        type: 'object',
        properties: {
          description: { type: 'string' },
          category: { type: 'string' },
          language: { type: 'string' },
          capabilities: { type: 'array', items: { type: 'string' } },
        },
        required: ['description'],
      },
    },
  }, async (request) => {
    const params = generateSkillSchema.parse(request.body);
    const { description, category, language, capabilities } = params;

    // Analyze description to extract key features
    const analysis = analyzeDescription(description);
    
    // Generate skill name
    const skillName = generateSkillName(description, analysis);
    
    // Infer category if not provided
    const inferredCategory = category || inferCategory(description, analysis);
    
    // Generate capabilities list
    const skillCapabilities = capabilities || generateCapabilities(description, analysis);

    // Generate the skill code scaffold
    const code = generateSkillCode({
      name: skillName,
      description,
      category: inferredCategory,
      language,
      capabilities: skillCapabilities,
      analysis,
    });

    // Generate manifest
    const manifest = generateManifest({
      name: skillName,
      description: analysis.improvedDescription || description,
      category: inferredCategory,
      capabilities: skillCapabilities,
      keywords: analysis.keywords,
    });

    // Generate README
    const readme = generateReadme({
      name: skillName,
      description: analysis.improvedDescription || description,
      capabilities: skillCapabilities,
      usage: analysis.usageHints,
    });

    return {
      generated: {
        name: skillName,
        category: inferredCategory,
        language,
      },
      analysis: {
        keywords: analysis.keywords,
        suggestedCapabilities: skillCapabilities,
        complexity: analysis.complexity,
      },
      files: {
        'skill.manifest.json': manifest,
        [`src/index.${language === 'python' ? 'py' : 'ts'}`]: code,
        'README.md': readme,
      },
      suggestions: [
        'Add error handling for edge cases',
        'Consider adding configuration options',
        'Include usage examples in the README',
        analysis.complexity === 'high' ? 'Consider breaking into smaller functions' : null,
      ].filter(Boolean),
    };
  });

  // Improve skill description
  app.post('/improve-description', {
    preHandler: authenticate,
    schema: {
      description: 'Improve a skill description using AI',
      tags: ['AI Assistant'],
      body: {
        type: 'object',
        properties: {
          currentDescription: { type: 'string' },
          skillName: { type: 'string' },
          targetAudience: { type: 'string' },
        },
        required: ['currentDescription'],
      },
    },
  }, async (request) => {
    const { currentDescription, skillName, targetAudience } = improveDescriptionSchema.parse(request.body);

    const improvements = improveDescription(currentDescription, {
      skillName,
      targetAudience,
    });

    return {
      original: currentDescription,
      improved: improvements.description,
      suggestions: improvements.suggestions,
      keywords: improvements.extractedKeywords,
      readabilityScore: improvements.readabilityScore,
    };
  });

  // Generate tests for a skill
  app.post('/generate-tests', {
    preHandler: authenticate,
    schema: {
      description: 'Generate test cases for a skill',
      tags: ['AI Assistant'],
      body: {
        type: 'object',
        properties: {
          skillName: { type: 'string' },
          skillCode: { type: 'string' },
          testFramework: { type: 'string' },
        },
        required: ['skillName'],
      },
    },
  }, async (request) => {
    const { skillName, skillCode, testFramework } = generateTestsSchema.parse(request.body);

    // Try to fetch skill from database if code not provided
    let code = skillCode;
    if (!code) {
      const skill = await prisma.skill.findUnique({
        where: { name: skillName },
        include: {
          versions: {
            orderBy: { publishedAt: 'desc' },
            take: 1,
          },
        },
      });

      if (skill?.versions[0]) {
        // In production, fetch actual code from storage
        code = `// Skill: ${skillName}\n// Version: ${skill.versions[0].version}`;
      }
    }

    const tests = generateTests({
      skillName,
      code: code || '',
      framework: testFramework,
    });

    return {
      skillName,
      framework: testFramework,
      tests: tests.testCode,
      testCases: tests.testCases,
      coverage: tests.estimatedCoverage,
      setup: tests.setupInstructions,
    };
  });

  // AI code review for skills
  app.post('/review-code', {
    preHandler: authenticate,
    schema: {
      description: 'AI-powered code review for skill code',
      tags: ['AI Assistant'],
      body: {
        type: 'object',
        properties: {
          code: { type: 'string' },
          language: { type: 'string' },
          context: { type: 'string' },
        },
        required: ['code'],
      },
    },
  }, async (request) => {
    const { code, language, context } = codeReviewSchema.parse(request.body);

    const review = reviewCode(code, { language, context });

    return {
      summary: review.summary,
      score: review.score,
      issues: review.issues,
      suggestions: review.suggestions,
      securityConcerns: review.securityConcerns,
      bestPractices: review.bestPractices,
    };
  });

  // Generate documentation for a skill
  app.post('/generate-docs', {
    preHandler: authenticate,
    schema: {
      description: 'Generate documentation for a skill',
      tags: ['AI Assistant'],
    },
  }, async (request) => {
    const { skillName, includeExamples = true } = request.body as {
      skillName: string;
      includeExamples?: boolean;
    };

    const skill = await prisma.skill.findUnique({
      where: { name: skillName },
      include: {
        versions: {
          orderBy: { publishedAt: 'desc' },
          take: 1,
        },
        author: { select: { displayName: true, username: true } },
      },
    });

    if (!skill) {
      return { error: 'Skill not found' };
    }

    const docs = generateDocumentation({
      name: skill.name,
      description: skill.description || '',
      category: skill.category,
      version: skill.versions[0]?.version,
      author: skill.author?.displayName || skill.author?.username || 'Unknown',
      includeExamples,
    });

    return {
      skill: skill.name,
      documentation: docs,
    };
  });
}

// Helper functions

interface DescriptionAnalysis {
  keywords: string[];
  complexity: 'low' | 'medium' | 'high';
  improvedDescription: string;
  usageHints: string[];
  domain: string;
}

function analyzeDescription(description: string): DescriptionAnalysis {
  const words = description.toLowerCase().split(/\s+/);
  
  // Extract keywords (nouns and technical terms)
  const stopWords = new Set(['a', 'an', 'the', 'is', 'are', 'that', 'which', 'for', 'to', 'and', 'or', 'it', 'this', 'can', 'will', 'should']);
  const keywords = words
    .filter(w => w.length > 3 && !stopWords.has(w))
    .filter((w, i, arr) => arr.indexOf(w) === i)
    .slice(0, 10);

  // Determine complexity based on description length and technical terms
  const technicalTerms = ['api', 'async', 'database', 'integration', 'authentication', 'parsing', 'analysis', 'transform'];
  const technicalCount = technicalTerms.filter(t => description.toLowerCase().includes(t)).length;
  const complexity = technicalCount > 2 || words.length > 50 ? 'high' : technicalCount > 0 || words.length > 20 ? 'medium' : 'low';

  // Infer domain
  const domains: Record<string, string[]> = {
    'devops': ['deploy', 'ci', 'cd', 'pipeline', 'container', 'kubernetes', 'docker'],
    'security': ['auth', 'security', 'encrypt', 'password', 'token', 'oauth'],
    'testing': ['test', 'mock', 'assert', 'coverage', 'spec'],
    'data': ['data', 'database', 'sql', 'query', 'analytics'],
    'documentation': ['doc', 'readme', 'comment', 'markdown'],
  };

  let domain = 'general';
  for (const [d, terms] of Object.entries(domains)) {
    if (terms.some(t => description.toLowerCase().includes(t))) {
      domain = d;
      break;
    }
  }

  // Generate usage hints
  const usageHints: string[] = [];
  if (description.includes('api')) usageHints.push('Can be used with external API integrations');
  if (description.includes('file')) usageHints.push('Supports file operations');
  if (description.includes('automat')) usageHints.push('Suitable for automation workflows');

  return {
    keywords,
    complexity,
    improvedDescription: improveDescriptionText(description),
    usageHints,
    domain,
  };
}

function improveDescriptionText(description: string): string {
  // Capitalize first letter
  let improved = description.charAt(0).toUpperCase() + description.slice(1);
  
  // Ensure it ends with a period
  if (!/[.!?]$/.test(improved)) {
    improved += '.';
  }

  // Add action verbs if missing
  const actionVerbs = ['enables', 'provides', 'automates', 'simplifies', 'helps'];
  const hasActionVerb = actionVerbs.some(v => improved.toLowerCase().includes(v));
  
  if (!hasActionVerb && improved.length < 100) {
    improved = `This skill ${improved.charAt(0).toLowerCase() + improved.slice(1)}`;
  }

  return improved;
}

function generateSkillName(description: string, analysis: DescriptionAnalysis): string {
  // Extract main noun phrases
  const words = description.split(/\s+/);
  const significantWords = words
    .filter(w => w.length > 4)
    .slice(0, 2)
    .map(w => w.replace(/[^a-zA-Z]/g, ''));

  if (significantWords.length > 0) {
    return `@skillforge/${significantWords.join('-').toLowerCase()}-skill`;
  }

  return `@skillforge/${analysis.domain}-skill`;
}

function inferCategory(_description: string, analysis: DescriptionAnalysis): string {
  const categoryMap: Record<string, string> = {
    'devops': 'DEVOPS',
    'security': 'SECURITY',
    'testing': 'TESTING',
    'data': 'DATA',
    'documentation': 'DOCUMENTATION',
    'general': 'PRODUCTIVITY',
  };

  return categoryMap[analysis.domain] || 'PRODUCTIVITY';
}

function generateCapabilities(description: string, _analysis: DescriptionAnalysis): string[] {
  const capabilities: string[] = [];
  const desc = description.toLowerCase();

  if (desc.includes('read') || desc.includes('fetch') || desc.includes('get')) {
    capabilities.push('read_data');
  }
  if (desc.includes('write') || desc.includes('save') || desc.includes('create')) {
    capabilities.push('write_data');
  }
  if (desc.includes('api') || desc.includes('http') || desc.includes('request')) {
    capabilities.push('network_access');
  }
  if (desc.includes('file') || desc.includes('directory')) {
    capabilities.push('file_system');
  }
  if (desc.includes('execute') || desc.includes('run') || desc.includes('command')) {
    capabilities.push('execute_commands');
  }

  return capabilities.length > 0 ? capabilities : ['general_purpose'];
}

interface SkillCodeOptions {
  name: string;
  description: string;
  category: string;
  language: string;
  capabilities: string[];
  analysis: DescriptionAnalysis;
}

function generateSkillCode(options: SkillCodeOptions): string {
  const { name, description, language, capabilities } = options;

  if (language === 'python') {
    return `"""
${name}

${description}
"""

from typing import Any, Dict

class Skill:
    """Main skill implementation."""
    
    def __init__(self, config: Dict[str, Any] = None):
        self.config = config or {}
    
    async def execute(self, context: Dict[str, Any]) -> Dict[str, Any]:
        """
        Execute the skill.
        
        Args:
            context: Execution context with input data
            
        Returns:
            Result dictionary
        """
        # TODO: Implement skill logic
        return {
            "success": True,
            "message": "Skill executed successfully",
            "data": {}
        }
    
    def get_capabilities(self) -> list:
        """Return list of capabilities."""
        return ${JSON.stringify(capabilities)}

# Export for skill loader
skill = Skill()
`;
  }

  // TypeScript (default)
  return `/**
 * ${name}
 * 
 * ${description}
 */

import { SkillContext, SkillResult } from '@skillforge/sdk';

export interface SkillConfig {
  // Add configuration options here
}

export interface SkillInput {
  // Define input parameters here
}

export interface SkillOutput {
  // Define output structure here
  success: boolean;
  message: string;
  data?: unknown;
}

export class ${toPascalCase(name.split('/').pop() || 'Skill')} {
  private config: SkillConfig;

  constructor(config: SkillConfig = {}) {
    this.config = config;
  }

  /**
   * Execute the skill
   */
  async execute(
    context: SkillContext,
    input: SkillInput
  ): Promise<SkillResult<SkillOutput>> {
    try {
      // TODO: Implement skill logic
      
      return {
        success: true,
        output: {
          success: true,
          message: 'Skill executed successfully',
          data: {},
        },
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Get skill capabilities
   */
  getCapabilities(): string[] {
    return ${JSON.stringify(capabilities)};
  }
}

// Export default instance
export default new ${toPascalCase(name.split('/').pop() || 'Skill')}();
`;
}

function toPascalCase(str: string): string {
  return str
    .replace(/[-_]/g, ' ')
    .split(' ')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join('');
}

interface ManifestOptions {
  name: string;
  description: string;
  category: string;
  capabilities: string[];
  keywords: string[];
}

function generateManifest(options: ManifestOptions): string {
  return JSON.stringify({
    name: options.name,
    version: '0.1.0',
    description: options.description,
    category: options.category,
    capabilities: options.capabilities,
    keywords: options.keywords,
    author: '',
    license: 'MIT',
    main: 'dist/index.js',
    engines: {
      node: '>=18.0.0',
    },
    skillforge: {
      minVersion: '1.0.0',
    },
  }, null, 2);
}

interface ReadmeOptions {
  name: string;
  description: string;
  capabilities: string[];
  usage: string[];
}

function generateReadme(options: ReadmeOptions): string {
  return `# ${options.name}

${options.description}

## Installation

\`\`\`bash
skillforge install ${options.name}
\`\`\`

## Capabilities

${options.capabilities.map(c => `- \`${c}\``).join('\n')}

## Usage

\`\`\`typescript
import skill from '${options.name}';

const result = await skill.execute(context, {
  // Add input parameters
});

console.log(result);
\`\`\`

${options.usage.length > 0 ? `## Notes\n\n${options.usage.map(u => `- ${u}`).join('\n')}` : ''}

## License

MIT
`;
}

interface ImproveOptions {
  skillName?: string;
  targetAudience?: string;
}

interface ImproveResult {
  description: string;
  suggestions: string[];
  extractedKeywords: string[];
  readabilityScore: number;
}

function improveDescription(original: string, options: ImproveOptions): ImproveResult {
  let improved = original;
  const suggestions: string[] = [];

  // Check length
  if (original.length < 50) {
    suggestions.push('Consider adding more detail about what the skill does');
  }

  if (original.length > 500) {
    suggestions.push('Description is quite long - consider being more concise');
  }

  // Check for action verbs
  const actionVerbs = ['enables', 'provides', 'automates', 'simplifies', 'integrates', 'analyzes'];
  if (!actionVerbs.some(v => original.toLowerCase().includes(v))) {
    suggestions.push('Add action verbs to make the description more engaging');
    improved = `This skill ${original.charAt(0).toLowerCase() + original.slice(1)}`;
  }

  // Check for benefits
  if (!original.includes('help') && !original.includes('improve') && !original.includes('save')) {
    suggestions.push('Consider mentioning the benefits users will get');
  }

  // Target audience
  if (options.targetAudience) {
    improved += ` Designed for ${options.targetAudience}.`;
  }

  // Extract keywords
  const words = original.toLowerCase().split(/\s+/);
  const keywords = words.filter(w => w.length > 4).slice(0, 5);

  // Calculate readability (simplified)
  const sentences = original.split(/[.!?]+/).length;
  const avgWordsPerSentence = words.length / Math.max(sentences, 1);
  const readabilityScore = Math.max(0, Math.min(100, 100 - (avgWordsPerSentence - 15) * 5));

  return {
    description: improved,
    suggestions,
    extractedKeywords: keywords,
    readabilityScore: Math.round(readabilityScore),
  };
}

interface TestOptions {
  skillName: string;
  code: string;
  framework: string;
}

interface TestResult {
  testCode: string;
  testCases: string[];
  estimatedCoverage: number;
  setupInstructions: string;
}

function generateTests(options: TestOptions): TestResult {
  const { skillName, framework } = options;
  const skillClass = toPascalCase(skillName.split('/').pop() || 'Skill');

  const testCases = [
    'should initialize with default config',
    'should execute successfully with valid input',
    'should handle missing required parameters',
    'should return error on invalid input',
    'should respect configuration options',
  ];

  let testCode: string;
  let setupInstructions: string;

  if (framework === 'pytest') {
    testCode = `"""Tests for ${skillName}"""

import pytest
from skill import Skill

@pytest.fixture
def skill():
    return Skill()

class Test${skillClass}:
    def test_initialization(self, skill):
        """${testCases[0]}"""
        assert skill is not None
        assert skill.config == {}
    
    @pytest.mark.asyncio
    async def test_execute_success(self, skill):
        """${testCases[1]}"""
        result = await skill.execute({"input": "test"})
        assert result["success"] is True
    
    @pytest.mark.asyncio
    async def test_missing_params(self, skill):
        """${testCases[2]}"""
        result = await skill.execute({})
        # Add assertions based on expected behavior
    
    @pytest.mark.asyncio
    async def test_invalid_input(self, skill):
        """${testCases[3]}"""
        result = await skill.execute({"input": None})
        # Add assertions based on expected behavior
`;
    setupInstructions = 'pip install pytest pytest-asyncio';
  } else {
    // Jest/Vitest style
    const importStatement = framework === 'vitest'
      ? "import { describe, it, expect, beforeEach } from 'vitest';"
      : '';

    testCode = `${importStatement}
import ${skillClass} from '../src/index';

describe('${skillName}', () => {
  let skill: typeof ${skillClass};

  beforeEach(() => {
    skill = ${skillClass};
  });

  it('${testCases[0]}', () => {
    expect(skill).toBeDefined();
    expect(skill.getCapabilities()).toBeInstanceOf(Array);
  });

  it('${testCases[1]}', async () => {
    const context = { user: { id: 'test' } };
    const input = { /* valid input */ };
    
    const result = await skill.execute(context, input);
    
    expect(result.success).toBe(true);
    expect(result.output).toBeDefined();
  });

  it('${testCases[2]}', async () => {
    const context = { user: { id: 'test' } };
    const input = {}; // Missing required params
    
    const result = await skill.execute(context, input);
    
    // Add assertions based on expected behavior
  });

  it('${testCases[3]}', async () => {
    const context = { user: { id: 'test' } };
    const input = { invalid: true };
    
    const result = await skill.execute(context, input);
    
    expect(result.success).toBe(false);
  });

  it('${testCases[4]}', async () => {
    // Test with custom configuration
    const customSkill = new (skill.constructor as any)({ option: 'value' });
    expect(customSkill).toBeDefined();
  });
});
`;
    setupInstructions = framework === 'vitest'
      ? 'npm install -D vitest'
      : framework === 'mocha'
      ? 'npm install -D mocha chai'
      : 'npm install -D jest @types/jest';
  }

  return {
    testCode,
    testCases,
    estimatedCoverage: 65,
    setupInstructions,
  };
}

interface ReviewOptions {
  language: string;
  context?: string;
}

interface CodeReview {
  summary: string;
  score: number;
  issues: Array<{ severity: string; line?: number; message: string }>;
  suggestions: string[];
  securityConcerns: string[];
  bestPractices: Array<{ followed: boolean; practice: string }>;
}

function reviewCode(code: string, _options: ReviewOptions): CodeReview {
  const issues: CodeReview['issues'] = [];
  const suggestions: string[] = [];
  const securityConcerns: string[] = [];
  const bestPractices: Array<{ followed: boolean; practice: string }> = [];

  const lines = code.split('\n');

  // Check for common issues
  lines.forEach((line, idx) => {
    // Console.log in production code
    if (line.includes('console.log') && !line.includes('//')) {
      issues.push({
        severity: 'warning',
        line: idx + 1,
        message: 'console.log found - consider using a proper logging library',
      });
    }

    // Hardcoded credentials
    if (/password|secret|api_key|apikey/i.test(line) && /['"]\w+['"]/.test(line)) {
      issues.push({
        severity: 'critical',
        line: idx + 1,
        message: 'Possible hardcoded credential detected',
      });
      securityConcerns.push('Hardcoded credentials detected - use environment variables');
    }

    // TODO comments
    if (line.includes('TODO') || line.includes('FIXME')) {
      issues.push({
        severity: 'info',
        line: idx + 1,
        message: 'Unresolved TODO/FIXME comment',
      });
    }

    // Very long lines
    if (line.length > 120) {
      issues.push({
        severity: 'warning',
        line: idx + 1,
        message: 'Line exceeds 120 characters - consider breaking it up',
      });
    }
  });

  // Check best practices
  bestPractices.push({
    followed: code.includes('try') && code.includes('catch'),
    practice: 'Error handling with try/catch',
  });

  bestPractices.push({
    followed: /\/\*\*[\s\S]*?\*\//.test(code) || /"""[\s\S]*?"""/.test(code),
    practice: 'Documentation comments present',
  });

  bestPractices.push({
    followed: code.includes('interface') || code.includes('type ') || code.includes('class'),
    practice: 'Type definitions used',
  });

  bestPractices.push({
    followed: !code.includes('any') || code.includes('// eslint-disable'),
    practice: 'Avoiding any type',
  });

  // Generate suggestions
  if (!code.includes('async') && code.includes('Promise')) {
    suggestions.push('Consider using async/await instead of raw Promises');
  }

  if (code.split('\n').length > 200) {
    suggestions.push('File is quite long - consider splitting into modules');
  }

  if (!code.includes('export')) {
    suggestions.push('No exports found - ensure the skill is properly exported');
  }

  // Calculate score
  const criticalCount = issues.filter(i => i.severity === 'critical').length;
  const warningCount = issues.filter(i => i.severity === 'warning').length;
  const followedPractices = bestPractices.filter(bp => bp.followed).length;

  let score = 100;
  score -= criticalCount * 20;
  score -= warningCount * 5;
  score -= (bestPractices.length - followedPractices) * 5;
  score = Math.max(0, Math.min(100, score));

  return {
    summary: `Code review complete. Found ${issues.length} issues and ${suggestions.length} suggestions.`,
    score,
    issues,
    suggestions,
    securityConcerns,
    bestPractices,
  };
}

interface DocsOptions {
  name: string;
  description: string;
  category: string;
  version?: string;
  author: string;
  includeExamples: boolean;
}

function generateDocumentation(options: DocsOptions): string {
  const { name, description, category, version, author, includeExamples } = options;

  let docs = `# ${name}

**Version:** ${version || '1.0.0'}  
**Author:** ${author}  
**Category:** ${category}

## Overview

${description}

## Installation

\`\`\`bash
skillforge install ${name}
\`\`\`

## Quick Start

\`\`\`typescript
import skill from '${name}';

// Initialize with optional configuration
const result = await skill.execute(context, {
  // input parameters
});
\`\`\`

## API Reference

### \`execute(context, input)\`

Main execution method.

**Parameters:**
- \`context\` - Execution context provided by Copilot
- \`input\` - Input parameters for the skill

**Returns:** Promise<SkillResult>

### \`getCapabilities()\`

Returns list of capabilities required by this skill.

`;

  if (includeExamples) {
    docs += `## Examples

### Basic Usage

\`\`\`typescript
const result = await skill.execute(context, {
  // Add example input
});

if (result.success) {
  console.log('Output:', result.output);
}
\`\`\`

### With Error Handling

\`\`\`typescript
try {
  const result = await skill.execute(context, input);
  if (!result.success) {
    console.error('Skill error:', result.error);
  }
} catch (error) {
  console.error('Unexpected error:', error);
}
\`\`\`

`;
  }

  docs += `## Changelog

See [CHANGELOG.md](./CHANGELOG.md) for version history.

## License

MIT
`;

  return docs;
}
