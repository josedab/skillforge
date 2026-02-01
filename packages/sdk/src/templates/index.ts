/**
 * SDK Project Templates
 * 
 * Pre-built templates for common skill types to help creators get started quickly.
 */

export interface SkillTemplate {
  name: string;
  description: string;
  category: string;
  manifest: TemplateManifest;
  sourceCode: string;
  testCode?: string;
}

export interface TemplateManifest {
  name: string;
  version: string;
  description: string;
  category: string;
  capabilities: string[];
  tools: ToolDefinition[];
  keywords: string[];
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, {
      type: string;
      description: string;
      default?: unknown;
    }>;
    required: string[];
  };
}

/**
 * Integration Template - For building API integrations (Slack, Jira, etc.)
 */
export const integrationTemplate: SkillTemplate = {
  name: 'integration',
  description: 'API integration skill template (e.g., Slack, Jira, Salesforce)',
  category: 'INTEGRATIONS',
  manifest: {
    name: '@namespace/my-integration',
    version: '1.0.0',
    description: 'Integration with [Service Name]',
    category: 'INTEGRATIONS',
    capabilities: ['service:read', 'service:write'],
    tools: [
      {
        name: 'get_item',
        description: 'Retrieve an item by ID',
        parameters: {
          type: 'object',
          properties: {
            id: { type: 'string', description: 'The item ID' },
          },
          required: ['id'],
        },
      },
      {
        name: 'list_items',
        description: 'List items with optional filters',
        parameters: {
          type: 'object',
          properties: {
            limit: { type: 'number', description: 'Maximum items to return', default: 10 },
            offset: { type: 'number', description: 'Offset for pagination', default: 0 },
          },
          required: [],
        },
      },
      {
        name: 'create_item',
        description: 'Create a new item',
        parameters: {
          type: 'object',
          properties: {
            name: { type: 'string', description: 'Item name' },
            data: { type: 'object', description: 'Item data' },
          },
          required: ['name'],
        },
      },
    ],
    keywords: ['integration', 'api'],
  },
  sourceCode: `import { defineSkill } from '@skillforge/sdk';

export interface IntegrationConfig {
  apiKey: string;
  baseUrl?: string;
}

interface ApiItem {
  id: string;
  name: string;
  data?: Record<string, unknown>;
}

export const integrationSkill = defineSkill<IntegrationConfig>({
  name: '@namespace/my-integration',
  version: '1.0.0',

  tools: [
    {
      name: 'get_item',
      description: 'Retrieve an item by ID',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'The item ID' },
        },
        required: ['id'],
      },
      execute: async (params, config) => {
        const { id } = params as { id: string };
        const baseUrl = config.baseUrl || 'https://api.example.com';
        
        const response = await fetch(\`\${baseUrl}/items/\${id}\`, {
          headers: {
            'Authorization': \`Bearer \${config.apiKey}\`,
            'Content-Type': 'application/json',
          },
        });

        if (!response.ok) {
          throw new Error(\`Failed to fetch item: \${response.statusText}\`);
        }

        return response.json();
      },
    },
    {
      name: 'list_items',
      description: 'List items with optional filters',
      parameters: {
        type: 'object',
        properties: {
          limit: { type: 'number', description: 'Maximum items to return', default: 10 },
          offset: { type: 'number', description: 'Offset for pagination', default: 0 },
        },
        required: [],
      },
      execute: async (params, config) => {
        const { limit = 10, offset = 0 } = params as { limit?: number; offset?: number };
        const baseUrl = config.baseUrl || 'https://api.example.com';
        
        const response = await fetch(
          \`\${baseUrl}/items?limit=\${limit}&offset=\${offset}\`,
          {
            headers: {
              'Authorization': \`Bearer \${config.apiKey}\`,
              'Content-Type': 'application/json',
            },
          }
        );

        if (!response.ok) {
          throw new Error(\`Failed to list items: \${response.statusText}\`);
        }

        return response.json();
      },
    },
    {
      name: 'create_item',
      description: 'Create a new item',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Item name' },
          data: { type: 'object', description: 'Item data' },
        },
        required: ['name'],
      },
      execute: async (params, config) => {
        const { name, data } = params as { name: string; data?: Record<string, unknown> };
        const baseUrl = config.baseUrl || 'https://api.example.com';
        
        const response = await fetch(\`\${baseUrl}/items\`, {
          method: 'POST',
          headers: {
            'Authorization': \`Bearer \${config.apiKey}\`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ name, data }),
        });

        if (!response.ok) {
          throw new Error(\`Failed to create item: \${response.statusText}\`);
        }

        return response.json();
      },
    },
  ],
});
`,
  testCode: `import { describe, it, expect, vi } from 'vitest';
import { integrationSkill } from './index';

describe('integration skill', () => {
  it('should be defined', () => {
    expect(integrationSkill).toBeDefined();
    expect(integrationSkill.name).toBe('@namespace/my-integration');
  });

  it('should have expected tools', () => {
    const instance = integrationSkill({ apiKey: 'test-key' });
    expect(instance.tools).toHaveLength(3);
    expect(instance.tools.map(t => t.name)).toEqual(['get_item', 'list_items', 'create_item']);
  });
});
`,
};

/**
 * Analysis Template - For code analysis and review skills
 */
export const analysisTemplate: SkillTemplate = {
  name: 'analysis',
  description: 'Code analysis and review skill template',
  category: 'ANALYSIS',
  manifest: {
    name: '@namespace/my-analyzer',
    version: '1.0.0',
    description: 'Code analysis and quality checks',
    category: 'ANALYSIS',
    capabilities: ['code:read', 'code:analyze'],
    tools: [
      {
        name: 'analyze_code',
        description: 'Analyze code for issues and improvements',
        parameters: {
          type: 'object',
          properties: {
            code: { type: 'string', description: 'Code to analyze' },
            language: { type: 'string', description: 'Programming language' },
          },
          required: ['code'],
        },
      },
      {
        name: 'check_complexity',
        description: 'Calculate code complexity metrics',
        parameters: {
          type: 'object',
          properties: {
            code: { type: 'string', description: 'Code to analyze' },
          },
          required: ['code'],
        },
      },
    ],
    keywords: ['analysis', 'code-review', 'quality'],
  },
  sourceCode: `import { defineSkill } from '@skillforge/sdk';

export interface AnalyzerConfig {
  strictMode?: boolean;
  maxComplexity?: number;
}

interface AnalysisResult {
  issues: Array<{
    type: 'error' | 'warning' | 'info';
    message: string;
    line?: number;
    suggestion?: string;
  }>;
  score: number;
}

interface ComplexityResult {
  cyclomaticComplexity: number;
  linesOfCode: number;
  maintainabilityIndex: number;
}

export const analyzerSkill = defineSkill<AnalyzerConfig>({
  name: '@namespace/my-analyzer',
  version: '1.0.0',

  tools: [
    {
      name: 'analyze_code',
      description: 'Analyze code for issues and improvements',
      parameters: {
        type: 'object',
        properties: {
          code: { type: 'string', description: 'Code to analyze' },
          language: { type: 'string', description: 'Programming language' },
        },
        required: ['code'],
      },
      execute: async (params, config) => {
        const { code, language = 'javascript' } = params as { code: string; language?: string };
        const issues: AnalysisResult['issues'] = [];
        
        // Example analysis rules
        const lines = code.split('\\n');
        
        lines.forEach((line, index) => {
          // Check for console.log in production code
          if (line.includes('console.log')) {
            issues.push({
              type: 'warning',
              message: 'Console.log statement found',
              line: index + 1,
              suggestion: 'Remove console.log or use a proper logging library',
            });
          }
          
          // Check for very long lines
          if (line.length > 100) {
            issues.push({
              type: 'info',
              message: 'Line exceeds 100 characters',
              line: index + 1,
              suggestion: 'Consider breaking this line into multiple lines',
            });
          }
          
          // Check for TODO comments
          if (line.includes('TODO') || line.includes('FIXME')) {
            issues.push({
              type: 'info',
              message: 'TODO/FIXME comment found',
              line: index + 1,
            });
          }
        });

        const score = Math.max(0, 100 - issues.filter(i => i.type === 'error').length * 20 
          - issues.filter(i => i.type === 'warning').length * 5);

        return { issues, score } as AnalysisResult;
      },
    },
    {
      name: 'check_complexity',
      description: 'Calculate code complexity metrics',
      parameters: {
        type: 'object',
        properties: {
          code: { type: 'string', description: 'Code to analyze' },
        },
        required: ['code'],
      },
      execute: async (params) => {
        const { code } = params as { code: string };
        
        const lines = code.split('\\n').filter(l => l.trim() && !l.trim().startsWith('//'));
        const linesOfCode = lines.length;
        
        // Simplified cyclomatic complexity calculation
        const keywords = ['if', 'else', 'for', 'while', 'case', 'catch', '&&', '||', '?'];
        let complexity = 1;
        
        keywords.forEach(keyword => {
          const regex = new RegExp(\`\\\\b\${keyword}\\\\b\`, 'g');
          const matches = code.match(regex);
          if (matches) {
            complexity += matches.length;
          }
        });

        // Simplified maintainability index
        const maintainabilityIndex = Math.max(0, 
          171 - 5.2 * Math.log(linesOfCode) - 0.23 * complexity
        );

        return {
          cyclomaticComplexity: complexity,
          linesOfCode,
          maintainabilityIndex: Math.round(maintainabilityIndex),
        } as ComplexityResult;
      },
    },
  ],
});
`,
};

/**
 * Documentation Template - For documentation generation skills
 */
export const documentationTemplate: SkillTemplate = {
  name: 'documentation',
  description: 'Documentation generation skill template',
  category: 'DOCUMENTATION',
  manifest: {
    name: '@namespace/my-docs',
    version: '1.0.0',
    description: 'Generate documentation from code',
    category: 'DOCUMENTATION',
    capabilities: ['docs:generate', 'docs:update'],
    tools: [
      {
        name: 'generate_docs',
        description: 'Generate documentation for code',
        parameters: {
          type: 'object',
          properties: {
            code: { type: 'string', description: 'Source code to document' },
            format: { type: 'string', description: 'Output format (markdown, html, json)' },
          },
          required: ['code'],
        },
      },
      {
        name: 'generate_readme',
        description: 'Generate a README file',
        parameters: {
          type: 'object',
          properties: {
            projectName: { type: 'string', description: 'Project name' },
            description: { type: 'string', description: 'Project description' },
            features: { type: 'array', description: 'List of features' },
          },
          required: ['projectName', 'description'],
        },
      },
    ],
    keywords: ['documentation', 'readme', 'jsdoc'],
  },
  sourceCode: `import { defineSkill } from '@skillforge/sdk';

export interface DocsConfig {
  style?: 'minimal' | 'detailed';
  includeExamples?: boolean;
}

export const docsSkill = defineSkill<DocsConfig>({
  name: '@namespace/my-docs',
  version: '1.0.0',

  tools: [
    {
      name: 'generate_docs',
      description: 'Generate documentation for code',
      parameters: {
        type: 'object',
        properties: {
          code: { type: 'string', description: 'Source code to document' },
          format: { type: 'string', description: 'Output format (markdown, html, json)' },
        },
        required: ['code'],
      },
      execute: async (params, config) => {
        const { code, format = 'markdown' } = params as { code: string; format?: string };
        const detailed = config.style === 'detailed';
        
        // Extract functions and classes
        const functionRegex = /(?:export\\s+)?(?:async\\s+)?function\\s+(\\w+)\\s*\\(([^)]*)\\)/g;
        const classRegex = /(?:export\\s+)?class\\s+(\\w+)/g;
        
        const functions: Array<{ name: string; params: string }> = [];
        const classes: string[] = [];
        
        let match;
        while ((match = functionRegex.exec(code)) !== null) {
          functions.push({ name: match[1], params: match[2] });
        }
        while ((match = classRegex.exec(code)) !== null) {
          classes.push(match[1]);
        }

        if (format === 'json') {
          return { functions, classes };
        }

        // Generate markdown
        let docs = '# API Documentation\\n\\n';
        
        if (classes.length > 0) {
          docs += '## Classes\\n\\n';
          classes.forEach(cls => {
            docs += \`### \${cls}\\n\\n\`;
            if (detailed) {
              docs += \`Description of \${cls} class.\\n\\n\`;
            }
          });
        }
        
        if (functions.length > 0) {
          docs += '## Functions\\n\\n';
          functions.forEach(fn => {
            docs += \`### \${fn.name}\\n\\n\`;
            docs += \`\\\`\\\`\\\`typescript\\n\${fn.name}(\${fn.params})\\n\\\`\\\`\\\`\\n\\n\`;
            if (detailed && fn.params) {
              docs += '**Parameters:**\\n\\n';
              fn.params.split(',').forEach(p => {
                const trimmed = p.trim();
                if (trimmed) {
                  docs += \`- \\\`\${trimmed}\\\`\\n\`;
                }
              });
              docs += '\\n';
            }
          });
        }

        return { documentation: docs, format };
      },
    },
    {
      name: 'generate_readme',
      description: 'Generate a README file',
      parameters: {
        type: 'object',
        properties: {
          projectName: { type: 'string', description: 'Project name' },
          description: { type: 'string', description: 'Project description' },
          features: { type: 'array', description: 'List of features' },
        },
        required: ['projectName', 'description'],
      },
      execute: async (params, config) => {
        const { projectName, description, features = [] } = params as {
          projectName: string;
          description: string;
          features?: string[];
        };
        
        let readme = \`# \${projectName}\\n\\n\`;
        readme += \`\${description}\\n\\n\`;
        
        if (features.length > 0) {
          readme += '## Features\\n\\n';
          features.forEach(feature => {
            readme += \`- \${feature}\\n\`;
          });
          readme += '\\n';
        }
        
        readme += '## Installation\\n\\n';
        readme += \`\\\`\\\`\\\`bash\\nnpm install \${projectName.toLowerCase().replace(/\\s+/g, '-')}\\n\\\`\\\`\\\`\\n\\n\`;
        
        readme += '## Usage\\n\\n';
        readme += \`\\\`\\\`\\\`javascript\\nimport { example } from '\${projectName.toLowerCase().replace(/\\s+/g, '-')}';\\n\\n// Your code here\\n\\\`\\\`\\\`\\n\\n\`;
        
        readme += '## License\\n\\nMIT\\n';

        return { readme };
      },
    },
  ],
});
`,
};

/**
 * Testing Template - For test generation skills
 */
export const testingTemplate: SkillTemplate = {
  name: 'testing',
  description: 'Test generation skill template',
  category: 'TESTING',
  manifest: {
    name: '@namespace/my-tester',
    version: '1.0.0',
    description: 'Generate tests for code',
    category: 'TESTING',
    capabilities: ['test:generate', 'test:analyze'],
    tools: [
      {
        name: 'generate_tests',
        description: 'Generate unit tests for code',
        parameters: {
          type: 'object',
          properties: {
            code: { type: 'string', description: 'Code to generate tests for' },
            framework: { type: 'string', description: 'Test framework (vitest, jest, mocha)' },
          },
          required: ['code'],
        },
      },
      {
        name: 'analyze_coverage',
        description: 'Analyze test coverage',
        parameters: {
          type: 'object',
          properties: {
            sourceCode: { type: 'string', description: 'Source code' },
            testCode: { type: 'string', description: 'Test code' },
          },
          required: ['sourceCode', 'testCode'],
        },
      },
    ],
    keywords: ['testing', 'unit-tests', 'coverage'],
  },
  sourceCode: `import { defineSkill } from '@skillforge/sdk';

export interface TesterConfig {
  framework?: 'vitest' | 'jest' | 'mocha';
  includeSnapshots?: boolean;
}

export const testerSkill = defineSkill<TesterConfig>({
  name: '@namespace/my-tester',
  version: '1.0.0',

  tools: [
    {
      name: 'generate_tests',
      description: 'Generate unit tests for code',
      parameters: {
        type: 'object',
        properties: {
          code: { type: 'string', description: 'Code to generate tests for' },
          framework: { type: 'string', description: 'Test framework (vitest, jest, mocha)' },
        },
        required: ['code'],
      },
      execute: async (params, config) => {
        const { code, framework = config.framework || 'vitest' } = params as {
          code: string;
          framework?: string;
        };
        
        // Extract function names
        const functionRegex = /(?:export\\s+)?(?:async\\s+)?function\\s+(\\w+)/g;
        const functions: string[] = [];
        
        let match;
        while ((match = functionRegex.exec(code)) !== null) {
          functions.push(match[1]);
        }

        // Generate test code
        let testCode = '';
        
        if (framework === 'vitest' || framework === 'jest') {
          testCode = \`import { describe, it, expect } from '\${framework}';\\n\`;
          testCode += \`import { \${functions.join(', ')} } from './index';\\n\\n\`;
          
          functions.forEach(fn => {
            testCode += \`describe('\${fn}', () => {\\n\`;
            testCode += \`  it('should be defined', () => {\\n\`;
            testCode += \`    expect(\${fn}).toBeDefined();\\n\`;
            testCode += \`  });\\n\\n\`;
            testCode += \`  it('should work correctly', () => {\\n\`;
            testCode += \`    // TODO: Add test implementation\\n\`;
            testCode += \`    expect(true).toBe(true);\\n\`;
            testCode += \`  });\\n\`;
            testCode += \`});\\n\\n\`;
          });
        } else if (framework === 'mocha') {
          testCode = \`const { expect } = require('chai');\\n\`;
          testCode += \`const { \${functions.join(', ')} } = require('./index');\\n\\n\`;
          
          functions.forEach(fn => {
            testCode += \`describe('\${fn}', function() {\\n\`;
            testCode += \`  it('should be defined', function() {\\n\`;
            testCode += \`    expect(\${fn}).to.exist;\\n\`;
            testCode += \`  });\\n\\n\`;
            testCode += \`  it('should work correctly', function() {\\n\`;
            testCode += \`    // TODO: Add test implementation\\n\`;
            testCode += \`    expect(true).to.be.true;\\n\`;
            testCode += \`  });\\n\`;
            testCode += \`});\\n\\n\`;
          });
        }

        return {
          tests: testCode,
          framework,
          functionsFound: functions.length,
        };
      },
    },
    {
      name: 'analyze_coverage',
      description: 'Analyze test coverage',
      parameters: {
        type: 'object',
        properties: {
          sourceCode: { type: 'string', description: 'Source code' },
          testCode: { type: 'string', description: 'Test code' },
        },
        required: ['sourceCode', 'testCode'],
      },
      execute: async (params) => {
        const { sourceCode, testCode } = params as { sourceCode: string; testCode: string };
        
        // Extract functions from source
        const functionRegex = /(?:export\\s+)?(?:async\\s+)?function\\s+(\\w+)/g;
        const sourceFunctions: string[] = [];
        
        let match;
        while ((match = functionRegex.exec(sourceCode)) !== null) {
          sourceFunctions.push(match[1]);
        }

        // Check which functions are tested
        const testedFunctions = sourceFunctions.filter(fn => 
          testCode.includes(\`describe('\${fn}'\`) || 
          testCode.includes(\`describe("\${fn}"\`) ||
          testCode.includes(\`test('\${fn}'\`) ||
          testCode.includes(\`it('\${fn}'\`)
        );

        const coverage = sourceFunctions.length > 0 
          ? (testedFunctions.length / sourceFunctions.length) * 100 
          : 100;

        return {
          totalFunctions: sourceFunctions.length,
          testedFunctions: testedFunctions.length,
          untestedFunctions: sourceFunctions.filter(fn => !testedFunctions.includes(fn)),
          coveragePercent: Math.round(coverage),
        };
      },
    },
  ],
});
`,
};

/**
 * All available templates
 */
export const templates: Record<string, SkillTemplate> = {
  integration: integrationTemplate,
  analysis: analysisTemplate,
  documentation: documentationTemplate,
  testing: testingTemplate,
};

/**
 * Get a template by name
 */
export function getTemplate(name: string): SkillTemplate | undefined {
  return templates[name];
}

/**
 * List all available templates
 */
export function listTemplates(): SkillTemplate[] {
  return Object.values(templates);
}
