import type { PromptTemplate, GenerationComplexity, GenerationContext } from './types';

const BASE_SYSTEM_PROMPT = `You are an expert at creating SkillForge skills for GitHub Copilot agents.
A skill is a modular, reusable capability that extends what AI agents can do.

When generating a skill:
1. Follow the SkillForge SDK patterns exactly
2. Use TypeScript with proper type definitions
3. Include comprehensive error handling
4. Add meaningful descriptions for all tools
5. Use Zod for parameter validation
6. Follow REST API best practices if integrating with APIs

The skill must export a factory function that creates the skill with configuration.`;

const SIMPLE_TEMPLATE = `
${BASE_SYSTEM_PROMPT}

Generate a SIMPLE skill with:
- 1-2 tools maximum
- Basic functionality
- Minimal error handling
- No complex state management

User Request: {{prompt}}

{{#if context.apiDocumentation}}
API Documentation:
{{context.apiDocumentation}}
{{/if}}

Generate a complete skill with:
1. skillforge.yaml manifest
2. src/index.ts implementation
3. Basic usage example
`;

const STANDARD_TEMPLATE = `
${BASE_SYSTEM_PROMPT}

Generate a STANDARD skill with:
- 3-5 tools
- Proper error handling and retries
- Input validation with Zod
- Comprehensive JSDoc documentation
- TypeScript interfaces for all data types

User Request: {{prompt}}

{{#if context.apiDocumentation}}
API Documentation:
{{context.apiDocumentation}}
{{/if}}

{{#if context.targetApis}}
Target APIs to integrate:
{{#each context.targetApis}}
- {{method}} {{endpoint}}: {{description}}
{{/each}}
{{/if}}

Generate a complete skill with:
1. skillforge.yaml manifest
2. src/index.ts main implementation
3. src/types.ts type definitions
4. Basic test file
5. README.md with usage examples
`;

const ADVANCED_TEMPLATE = `
${BASE_SYSTEM_PROMPT}

Generate an ADVANCED skill with:
- Multiple tools (5+) organized logically
- Comprehensive error handling with custom error types
- Rate limiting and retry logic
- Caching where appropriate
- Full test coverage
- Detailed documentation
- Authentication handling
- Pagination support for list operations

User Request: {{prompt}}

{{#if context.apiDocumentation}}
API Documentation:
{{context.apiDocumentation}}
{{/if}}

{{#if context.targetApis}}
Target APIs to integrate:
{{#each context.targetApis}}
- {{method}} {{endpoint}}: {{description}}
{{/each}}
{{/if}}

{{#if context.codeExamples}}
Reference Code Examples:
{{#each context.codeExamples}}
---
{{this}}
---
{{/each}}
{{/if}}

{{#if context.additionalNotes}}
Additional Requirements:
{{context.additionalNotes}}
{{/if}}

Generate a complete, production-ready skill with:
1. skillforge.yaml manifest with all metadata
2. src/index.ts main skill definition
3. src/tools/ directory with separate files per tool
4. src/types.ts comprehensive type definitions
5. src/utils.ts helper functions
6. src/errors.ts custom error classes
7. __tests__/ directory with test files
8. README.md with complete documentation
`;

export class PromptBuilder {
  private templates: Map<GenerationComplexity, PromptTemplate> = new Map([
    ['SIMPLE', {
      name: 'Simple Skill',
      description: 'Basic skill with 1-2 tools',
      template: SIMPLE_TEMPLATE,
      variables: ['prompt', 'context'],
      complexity: 'SIMPLE',
    }],
    ['STANDARD', {
      name: 'Standard Skill',
      description: 'Standard skill with 3-5 tools and proper patterns',
      template: STANDARD_TEMPLATE,
      variables: ['prompt', 'context'],
      complexity: 'STANDARD',
    }],
    ['ADVANCED', {
      name: 'Advanced Skill',
      description: 'Production-ready skill with comprehensive features',
      template: ADVANCED_TEMPLATE,
      variables: ['prompt', 'context'],
      complexity: 'ADVANCED',
    }],
  ]);

  buildPrompt(
    prompt: string,
    complexity: GenerationComplexity,
    context?: GenerationContext
  ): string {
    const template = this.templates.get(complexity);
    if (!template) {
      throw new Error(`Unknown complexity level: ${complexity}`);
    }

    let result = template.template;

    // Replace main prompt
    result = result.replace('{{prompt}}', prompt);

    // Handle context sections
    if (context?.apiDocumentation) {
      result = result.replace(
        /\{\{#if context\.apiDocumentation\}\}([\s\S]*?)\{\{\/if\}\}/g,
        (_, content) => content.replace('{{context.apiDocumentation}}', context.apiDocumentation!)
      );
    } else {
      result = result.replace(/\{\{#if context\.apiDocumentation\}\}[\s\S]*?\{\{\/if\}\}/g, '');
    }

    if (context?.targetApis && context.targetApis.length > 0) {
      const apisText = context.targetApis
        .map(api => `- ${api.method} ${api.endpoint}: ${api.description || ''}`)
        .join('\n');
      result = result.replace(
        /\{\{#if context\.targetApis\}\}([\s\S]*?)\{\{#each context\.targetApis\}\}[\s\S]*?\{\{\/each\}\}([\s\S]*?)\{\{\/if\}\}/g,
        `$1${apisText}$2`
      );
    } else {
      result = result.replace(/\{\{#if context\.targetApis\}\}[\s\S]*?\{\{\/if\}\}/g, '');
    }

    if (context?.codeExamples && context.codeExamples.length > 0) {
      const examplesText = context.codeExamples.map(ex => `---\n${ex}\n---`).join('\n');
      result = result.replace(
        /\{\{#if context\.codeExamples\}\}([\s\S]*?)\{\{#each context\.codeExamples\}\}[\s\S]*?\{\{\/each\}\}([\s\S]*?)\{\{\/if\}\}/g,
        `$1${examplesText}$2`
      );
    } else {
      result = result.replace(/\{\{#if context\.codeExamples\}\}[\s\S]*?\{\{\/if\}\}/g, '');
    }

    if (context?.additionalNotes) {
      result = result.replace(
        /\{\{#if context\.additionalNotes\}\}([\s\S]*?)\{\{\/if\}\}/g,
        (_, content) => content.replace('{{context.additionalNotes}}', context.additionalNotes!)
      );
    } else {
      result = result.replace(/\{\{#if context\.additionalNotes\}\}[\s\S]*?\{\{\/if\}\}/g, '');
    }

    // Clean up extra whitespace
    result = result.replace(/\n{3,}/g, '\n\n').trim();

    return result;
  }

  getTemplate(complexity: GenerationComplexity): PromptTemplate | undefined {
    return this.templates.get(complexity);
  }

  getAvailableTemplates(): Array<{ name: string; description: string; complexity: GenerationComplexity }> {
    return Array.from(this.templates.values()).map(t => ({
      name: t.name,
      description: t.description,
      complexity: t.complexity,
    }));
  }
}

export const promptBuilder = new PromptBuilder();
