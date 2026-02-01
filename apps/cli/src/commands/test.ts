import { Command } from 'commander';
import { spawn } from 'child_process';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import YAML from 'yaml';

import { output } from '../utils/output';

interface SkillforgeManifest {
  name: string;
  version: string;
}

export const testCommand = new Command('test')
  .description('Run tests for a skill project')
  .option('-w, --watch', 'Run tests in watch mode')
  .option('-c, --coverage', 'Generate coverage report')
  .option('--reporter <reporter>', 'Test reporter (default, verbose, json)')
  .action(async (options) => {
    const cwd = process.cwd();
    const manifestPath = join(cwd, 'skillforge.yaml');
    const packagePath = join(cwd, 'package.json');

    // Check if we're in a skill project
    if (!existsSync(manifestPath)) {
      output.error('No skillforge.yaml found. Are you in a skill project directory?');
      process.exit(1);
    }

    if (!existsSync(packagePath)) {
      output.error('No package.json found. Run `npm init` first.');
      process.exit(1);
    }

    // Read manifest for skill name
    const manifest: SkillforgeManifest = YAML.parse(readFileSync(manifestPath, 'utf-8'));
    output.info(`Running tests for ${manifest.name}...`);

    // Build test command args
    const args: string[] = ['test'];

    if (options.watch) {
      args.push('--', '--watch');
    } else {
      args.push('--', '--run');
    }

    if (options.coverage) {
      args.push('--coverage');
    }

    if (options.reporter) {
      args.push('--reporter', options.reporter);
    }

    // Check if test script exists in package.json
    const pkg = JSON.parse(readFileSync(packagePath, 'utf-8'));
    if (!pkg.scripts?.test) {
      output.warn('No test script found in package.json');
      output.info('Add a test script: "test": "vitest"');
      
      // Try running vitest directly
      output.info('Attempting to run vitest directly...');
      args[0] = 'vitest';
      args.splice(1, 1); // Remove 'test' from args
    }

    // Run tests
    const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const child = spawn(npmCmd, args, {
      cwd,
      stdio: 'inherit',
      shell: true,
    });

    child.on('error', (error) => {
      output.error(`Failed to run tests: ${error.message}`);
      process.exit(1);
    });

    child.on('close', (code) => {
      if (code === 0) {
        output.success('Tests passed!');
      } else {
        output.error(`Tests failed with exit code ${code}`);
        process.exit(code || 1);
      }
    });
  });
