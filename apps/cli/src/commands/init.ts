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

export const initCommand = new Command('init')
  .description('Initialize a new skill project')
  .option('-y, --yes', 'Skip prompts and use defaults')
  .option('-n, --name <name>', 'Skill name (e.g., @myname/my-skill)')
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
    };

    if (options.yes) {
      const dirName = cwd.split('/').pop() || 'my-skill';
      answers = {
        name: options.name || `@${defaultNamespace}/${dirName}`,
        description: 'A SkillForge skill for Copilot agents',
        category: 'OTHER',
        license: 'MIT',
        pricing: 'free',
      };
    } else {
      const dirName = cwd.split('/').pop() || 'my-skill';
      
      answers = await inquirer.prompt([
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
      tools: [
        {
          name: 'example_tool',
          description: 'An example tool - replace with your own',
          parameters: {
            type: 'object',
            properties: {
              input: {
                type: 'string',
                description: 'Input parameter',
              },
            },
            required: ['input'],
          },
        },
      ],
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
      const indexContent = `import { defineSkill } from '@skillforge/sdk';

export interface ${toPascalCase(answers.name.split('/')[1])}Config {
  // Add your configuration options here
  apiKey?: string;
}

export const ${toCamelCase(answers.name.split('/')[1])}Skill = defineSkill<${toPascalCase(answers.name.split('/')[1])}Config>({
  name: '${answers.name}',
  version: '0.1.0',
  
  tools: [
    {
      name: 'example_tool',
      description: 'An example tool - replace with your own',
      parameters: {
        type: 'object',
        properties: {
          input: {
            type: 'string',
            description: 'Input parameter',
          },
        },
        required: ['input'],
      },
      execute: async (params, config) => {
        // Implement your tool logic here
        return {
          result: \`Processed: \${params.input}\`,
        };
      },
    },
  ],
});
`;
      writeFileSync(indexPath, indexContent);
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

    output.success('Skill project initialized!');
    console.log(`
  Created files:
    ${manifestPath}
    ${indexPath}
    ${pkgPath}
    ${tsconfigPath}

  Next steps:
    1. Run ${output.info('npm install')} to install dependencies
    2. Edit src/index.ts to implement your skill
    3. Run ${output.info('npm run build')} to build
    4. Run ${output.info('skillforge publish')} to publish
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
