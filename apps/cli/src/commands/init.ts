import { Command } from 'commander';
import inquirer from 'inquirer';
import { writeFileSync, existsSync, mkdirSync } from 'fs';
import { join } from 'path';
import YAML from 'yaml';

import { output } from '../utils/output';
import { getConfig } from '../utils/config';

const CATEGORIES = [
  'INTEGRATIONS',
  'ANALYSIS',
  'CODE_GENERATION',
  'DOCUMENTATION',
  'TESTING',
  'DEVOPS',
  'DATA',
  'SECURITY',
  'OTHER',
];

const TEMPLATES = [
  { name: 'basic', description: 'Basic skill with a simple example tool' },
  { name: 'integration', description: 'API integration (Slack, Jira, etc.)' },
  { name: 'analysis', description: 'Code analysis and review' },
  { name: 'documentation', description: 'Documentation generation' },
  { name: 'testing', description: 'Test generation and coverage' },
];

export const initCommand = new Command('init')
  .description('Initialize a new skill project')
  .option('-y, --yes', 'Skip prompts and use defaults')
  .option('-n, --name <name>', 'Skill name (e.g., @myname/my-skill)')
  .option('-t, --template <template>', 'Project template (basic, integration, analysis, documentation, testing)')
  .action(async (options) => {
    const cwd = process.cwd();
    const manifestPath = join(cwd, 'skillforge.yaml');

    if (existsSync(manifestPath)) {
      output.error('skillforge.yaml already exists in this directory');
      process.exit(1);
    }

    const config = getConfig();
    const defaultNamespace = config.username || 'myname';

    let answers: {
      name: string;
      description: string;
      category: string;
      license: string;
      pricing: string;
      template: string;
    };

    if (options.yes) {
      const dirName = cwd.split('/').pop() || 'my-skill';
      answers = {
        name: options.name || `@${defaultNamespace}/${dirName}`,
        description: 'A SkillForge skill for Copilot agents',
        category: 'OTHER',
        license: 'MIT',
        pricing: 'free',
        template: options.template || 'basic',
      };
    } else {
      const dirName = cwd.split('/').pop() || 'my-skill';
      
      answers = await inquirer.prompt([
        {
          type: 'list',
          name: 'template',
          message: 'Template:',
          choices: TEMPLATES.map(t => ({ name: `${t.name} - ${t.description}`, value: t.name })),
          default: options.template || 'basic',
        },
        {
          type: 'input',
          name: 'name',
          message: 'Skill name:',
          default: options.name || `@${defaultNamespace}/${dirName}`,
          validate: (input: string) => {
            if (!/^@[\w-]+\/[\w-]+$/.test(input)) {
              return 'Name must be in format @namespace/package-name';
            }
            return true;
          },
        },
        {
          type: 'input',
          name: 'description',
          message: 'Description:',
          validate: (input: string) => input.length >= 10 || 'Description must be at least 10 characters',
        },
        {
          type: 'list',
          name: 'category',
          message: 'Category:',
          choices: CATEGORIES,
        },
        {
          type: 'input',
          name: 'license',
          message: 'License:',
          default: 'MIT',
        },
        {
          type: 'list',
          name: 'pricing',
          message: 'Pricing:',
          choices: ['free', 'paid'],
          default: 'free',
        },
      ]);
    }

    const manifest = {
      name: answers.name,
      version: '0.1.0',
      description: answers.description,
      author: {
        name: config.username || 'Your Name',
      },
      license: answers.license,
      ...(answers.pricing === 'paid' && {
        pricing: {
          type: 'SUBSCRIPTION',
          price: 9.99,
          currency: 'USD',
          billing: 'MONTHLY',
        },
      }),
      copilot: {
        sdkVersion: '>=1.0.0',
      },
      capabilities: [],
      tools: getToolsForTemplate(answers.template),
      keywords: [],
    };

    // Write manifest
    writeFileSync(manifestPath, YAML.stringify(manifest, { indent: 2 }));

    // Create src directory and index.ts
    const srcDir = join(cwd, 'src');
    if (!existsSync(srcDir)) {
      mkdirSync(srcDir);
    }

    const indexPath = join(srcDir, 'index.ts');
    if (!existsSync(indexPath)) {
      const indexContent = getSourceCodeForTemplate(answers.template, answers.name);
      writeFileSync(indexPath, indexContent);
    }

    // Create test file for template
    const testDir = join(srcDir, '__tests__');
    if (!existsSync(testDir)) {
      mkdirSync(testDir);
    }
    
    const testPath = join(testDir, 'index.test.ts');
    if (!existsSync(testPath)) {
      const testContent = getTestCodeForTemplate(answers.template, answers.name);
      writeFileSync(testPath, testContent);
    }

    // Create package.json if it doesn't exist
    const pkgPath = join(cwd, 'package.json');
    if (!existsSync(pkgPath)) {
      const pkg = {
        name: answers.name,
        version: '0.1.0',
        description: answers.description,
        main: 'dist/index.js',
        types: 'dist/index.d.ts',
        scripts: {
          build: 'tsc',
          dev: 'tsc --watch',
          test: 'vitest',
        },
        dependencies: {
          '@skillforge/sdk': '^1.0.0',
        },
        devDependencies: {
          typescript: '^5.3.0',
          vitest: '^1.3.0',
        },
        license: answers.license,
      };
      writeFileSync(pkgPath, JSON.stringify(pkg, null, 2));
    }

    // Create tsconfig.json if it doesn't exist
    const tsconfigPath = join(cwd, 'tsconfig.json');
    if (!existsSync(tsconfigPath)) {
      const tsconfig = {
        compilerOptions: {
          target: 'ES2022',
          module: 'NodeNext',
          moduleResolution: 'NodeNext',
          declaration: true,
          outDir: 'dist',
          rootDir: 'src',
          strict: true,
          esModuleInterop: true,
          skipLibCheck: true,
        },
        include: ['src/**/*'],
        exclude: ['node_modules', 'dist'],
      };
      writeFileSync(tsconfigPath, JSON.stringify(tsconfig, null, 2));
    }

    output.success(`Skill project initialized with "${answers.template}" template!`);
    console.log(`
  Created files:
    ${manifestPath}
    ${indexPath}
    ${testPath}
    ${pkgPath}
    ${tsconfigPath}

  Next steps:
    1. Run ${output.formatInfo('npm install')} to install dependencies
    2. Edit src/index.ts to implement your skill
    3. Run ${output.formatInfo('npm run build')} to build
    4. Run ${output.formatInfo('skillforge publish')} to publish
`);
  });

function toPascalCase(str: string): string {
  return str
    .split('-')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join('');
}

function toCamelCase(str: string): string {
  const pascal = toPascalCase(str);
  return pascal.charAt(0).toLowerCase() + pascal.slice(1);
}

interface ToolDefinition {
  name: string;
  description: string;
  parameters: {
    type: string;
    properties: Record<string, { type: string; description: string }>;
    required: string[];
  };
}

function getToolsForTemplate(template: string): ToolDefinition[] {
  switch (template) {
    case 'integration':
      return [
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
              limit: { type: 'number', description: 'Maximum items to return' },
              offset: { type: 'number', description: 'Offset for pagination' },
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
      ];
    case 'analysis':
      return [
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
      ];
    case 'documentation':
      return [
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
            },
            required: ['projectName', 'description'],
          },
        },
      ];
    case 'testing':
      return [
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
      ];
    default:
      return [
        {
          name: 'example_tool',
          description: 'An example tool - replace with your own',
          parameters: {
            type: 'object',
            properties: {
              input: { type: 'string', description: 'Input parameter' },
            },
            required: ['input'],
          },
        },
      ];
  }
}

function getSourceCodeForTemplate(template: string, skillName: string): string {
  const packageName = skillName.split('/')[1];
  const pascalName = toPascalCase(packageName);
  const camelName = toCamelCase(packageName);

  switch (template) {
    case 'integration':
      return `import { defineSkill } from '@skillforge/sdk';

export interface ${pascalName}Config {
  apiKey: string;
  baseUrl?: string;
}

export const ${camelName}Skill = defineSkill<${pascalName}Config>({
  name: '${skillName}',
  version: '0.1.0',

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
          limit: { type: 'number', description: 'Maximum items to return' },
          offset: { type: 'number', description: 'Offset for pagination' },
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
`;

    case 'analysis':
      return `import { defineSkill } from '@skillforge/sdk';

export interface ${pascalName}Config {
  strictMode?: boolean;
  maxComplexity?: number;
}

interface AnalysisIssue {
  type: 'error' | 'warning' | 'info';
  message: string;
  line?: number;
  suggestion?: string;
}

export const ${camelName}Skill = defineSkill<${pascalName}Config>({
  name: '${skillName}',
  version: '0.1.0',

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
        const issues: AnalysisIssue[] = [];
        
        const lines = code.split('\\n');
        
        lines.forEach((line, index) => {
          if (line.includes('console.log')) {
            issues.push({
              type: 'warning',
              message: 'Console.log statement found',
              line: index + 1,
              suggestion: 'Remove console.log or use a proper logging library',
            });
          }
          
          if (line.length > 100) {
            issues.push({
              type: 'info',
              message: 'Line exceeds 100 characters',
              line: index + 1,
              suggestion: 'Consider breaking this line into multiple lines',
            });
          }
        });

        const score = Math.max(0, 100 - issues.filter(i => i.type === 'error').length * 20 
          - issues.filter(i => i.type === 'warning').length * 5);

        return { issues, score };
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
        
        const keywords = ['if', 'else', 'for', 'while', 'case', 'catch', '&&', '||', '?'];
        let complexity = 1;
        
        keywords.forEach(keyword => {
          const regex = new RegExp(\`\\\\b\${keyword}\\\\b\`, 'g');
          const matches = code.match(regex);
          if (matches) {
            complexity += matches.length;
          }
        });

        const maintainabilityIndex = Math.max(0, 
          171 - 5.2 * Math.log(linesOfCode) - 0.23 * complexity
        );

        return {
          cyclomaticComplexity: complexity,
          linesOfCode,
          maintainabilityIndex: Math.round(maintainabilityIndex),
        };
      },
    },
  ],
});
`;

    case 'documentation':
      return `import { defineSkill } from '@skillforge/sdk';

export interface ${pascalName}Config {
  style?: 'minimal' | 'detailed';
  includeExamples?: boolean;
}

export const ${camelName}Skill = defineSkill<${pascalName}Config>({
  name: '${skillName}',
  version: '0.1.0',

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

        let docs = '# API Documentation\\n\\n';
        
        if (classes.length > 0) {
          docs += '## Classes\\n\\n';
          classes.forEach(cls => {
            docs += \`### \${cls}\\n\\n\`;
          });
        }
        
        if (functions.length > 0) {
          docs += '## Functions\\n\\n';
          functions.forEach(fn => {
            docs += \`### \${fn.name}\\n\\n\`;
            docs += \`\\\`\\\`\\\`typescript\\n\${fn.name}(\${fn.params})\\n\\\`\\\`\\\`\\n\\n\`;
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
        },
        required: ['projectName', 'description'],
      },
      execute: async (params) => {
        const { projectName, description } = params as {
          projectName: string;
          description: string;
        };
        
        let readme = \`# \${projectName}\\n\\n\`;
        readme += \`\${description}\\n\\n\`;
        readme += '## Installation\\n\\n';
        readme += \`\\\`\\\`\\\`bash\\nnpm install \${projectName.toLowerCase().replace(/\\s+/g, '-')}\\n\\\`\\\`\\\`\\n\\n\`;
        readme += '## License\\n\\nMIT\\n';

        return { readme };
      },
    },
  ],
});
`;

    case 'testing':
      return `import { defineSkill } from '@skillforge/sdk';

export interface ${pascalName}Config {
  framework?: 'vitest' | 'jest' | 'mocha';
  includeSnapshots?: boolean;
}

export const ${camelName}Skill = defineSkill<${pascalName}Config>({
  name: '${skillName}',
  version: '0.1.0',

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
        
        const functionRegex = /(?:export\\s+)?(?:async\\s+)?function\\s+(\\w+)/g;
        const functions: string[] = [];
        
        let match;
        while ((match = functionRegex.exec(code)) !== null) {
          functions.push(match[1]);
        }

        let testCode = \`import { describe, it, expect } from '\${framework}';\\n\`;
        testCode += \`import { \${functions.join(', ')} } from './index';\\n\\n\`;
        
        functions.forEach(fn => {
          testCode += \`describe('\${fn}', () => {\\n\`;
          testCode += \`  it('should be defined', () => {\\n\`;
          testCode += \`    expect(\${fn}).toBeDefined();\\n\`;
          testCode += \`  });\\n\`;
          testCode += \`});\\n\\n\`;
        });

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
        
        const functionRegex = /(?:export\\s+)?(?:async\\s+)?function\\s+(\\w+)/g;
        const sourceFunctions: string[] = [];
        
        let match;
        while ((match = functionRegex.exec(sourceCode)) !== null) {
          sourceFunctions.push(match[1]);
        }

        const testedFunctions = sourceFunctions.filter(fn => 
          testCode.includes(\`describe('\${fn}'\`) || testCode.includes(\`test('\${fn}'\`)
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
`;

    default:
      return `import { defineSkill } from '@skillforge/sdk';

export interface ${pascalName}Config {
  apiKey?: string;
}

export const ${camelName}Skill = defineSkill<${pascalName}Config>({
  name: '${skillName}',
  version: '0.1.0',
  
  tools: [
    {
      name: 'example_tool',
      description: 'An example tool - replace with your own',
      parameters: {
        type: 'object',
        properties: {
          input: { type: 'string', description: 'Input parameter' },
        },
        required: ['input'],
      },
      execute: async (params, config) => {
        const { input } = params as { input: string };
        return { result: \`Processed: \${input}\` };
      },
    },
  ],
});
`;
  }
}

function getTestCodeForTemplate(template: string, skillName: string): string {
  const packageName = skillName.split('/')[1];
  const camelName = toCamelCase(packageName);

  return `import { describe, it, expect } from 'vitest';
import { ${camelName}Skill } from '../index';

describe('${packageName} skill', () => {
  it('should be defined', () => {
    expect(${camelName}Skill).toBeDefined();
  });

  it('should create instance with config', () => {
    const instance = ${camelName}Skill({ ${template === 'integration' ? "apiKey: 'test-key'" : ''} });
    expect(instance).toBeDefined();
    expect(instance.name).toBe('${skillName}');
  });

  it('should have expected tools', () => {
    const instance = ${camelName}Skill({ ${template === 'integration' ? "apiKey: 'test-key'" : ''} });
    expect(instance.tools.length).toBeGreaterThan(0);
  });
});
`;
}
