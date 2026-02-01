import { Command } from 'commander';
import ora from 'ora';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import YAML from 'yaml';
import chalk from 'chalk';

import { output } from '../utils/output';

interface SkillforgeManifest {
  name: string;
  version: string;
  description?: string;
  author?: {
    name?: string;
    email?: string;
  };
  license?: string;
  copilot?: {
    sdkVersion?: string;
    mcpVersion?: string;
  };
  capabilities?: string[];
  tools?: Array<{
    name: string;
    description: string;
    parameters?: {
      type: string;
      properties?: Record<string, unknown>;
      required?: string[];
    };
  }>;
  keywords?: string[];
  repository?: string;
  documentation?: string;
}

interface ValidationError {
  field: string;
  message: string;
  severity: 'error' | 'warning';
}

export const validateCommand = new Command('validate')
  .description('Validate a skill manifest before publishing')
  .option('--fix', 'Attempt to fix common issues')
  .option('--strict', 'Enable strict validation (warnings become errors)')
  .action(async (options) => {
    const cwd = process.cwd();
    const manifestPath = join(cwd, 'skillforge.yaml');
    const packagePath = join(cwd, 'package.json');
    const srcPath = join(cwd, 'src', 'index.ts');

    const spinner = ora('Validating skill...').start();
    const errors: ValidationError[] = [];

    // Check manifest exists
    if (!existsSync(manifestPath)) {
      spinner.fail('Validation failed');
      output.error('No skillforge.yaml found. Run `skillforge init` to create one.');
      process.exit(1);
    }

    let manifest: SkillforgeManifest;
    try {
      manifest = YAML.parse(readFileSync(manifestPath, 'utf-8'));
    } catch (error) {
      spinner.fail('Validation failed');
      output.error(`Invalid YAML in skillforge.yaml: ${(error as Error).message}`);
      process.exit(1);
    }

    // Validate required fields
    if (!manifest.name) {
      errors.push({ field: 'name', message: 'Name is required', severity: 'error' });
    } else if (!/^@[\w-]+\/[\w-]+$/.test(manifest.name)) {
      errors.push({ 
        field: 'name', 
        message: 'Name must be in format @namespace/package-name', 
        severity: 'error' 
      });
    }

    if (!manifest.version) {
      errors.push({ field: 'version', message: 'Version is required', severity: 'error' });
    } else if (!/^\d+\.\d+\.\d+/.test(manifest.version)) {
      errors.push({ 
        field: 'version', 
        message: 'Version must follow semver (e.g., 1.0.0)', 
        severity: 'error' 
      });
    }

    if (!manifest.description) {
      errors.push({ field: 'description', message: 'Description is recommended', severity: 'warning' });
    } else if (manifest.description.length < 10) {
      errors.push({ 
        field: 'description', 
        message: 'Description should be at least 10 characters', 
        severity: 'warning' 
      });
    } else if (manifest.description.length > 200) {
      errors.push({ 
        field: 'description', 
        message: 'Description should be under 200 characters', 
        severity: 'warning' 
      });
    }

    // Validate author
    if (!manifest.author?.name) {
      errors.push({ field: 'author.name', message: 'Author name is recommended', severity: 'warning' });
    }

    // Validate license
    if (!manifest.license) {
      errors.push({ field: 'license', message: 'License is recommended', severity: 'warning' });
    }

    // Validate copilot SDK version
    if (!manifest.copilot?.sdkVersion) {
      errors.push({ 
        field: 'copilot.sdkVersion', 
        message: 'SDK version requirement is recommended', 
        severity: 'warning' 
      });
    }

    // Validate tools
    if (!manifest.tools || manifest.tools.length === 0) {
      errors.push({ field: 'tools', message: 'At least one tool is required', severity: 'error' });
    } else {
      manifest.tools.forEach((tool, index) => {
        if (!tool.name) {
          errors.push({ 
            field: `tools[${index}].name`, 
            message: 'Tool name is required', 
            severity: 'error' 
          });
        } else if (!/^[a-z][a-z0-9_]*$/.test(tool.name)) {
          errors.push({ 
            field: `tools[${index}].name`, 
            message: 'Tool name must be lowercase with underscores (e.g., get_user)', 
            severity: 'error' 
          });
        }

        if (!tool.description) {
          errors.push({ 
            field: `tools[${index}].description`, 
            message: 'Tool description is required', 
            severity: 'error' 
          });
        } else if (tool.description.length < 10) {
          errors.push({ 
            field: `tools[${index}].description`, 
            message: 'Tool description should be at least 10 characters', 
            severity: 'warning' 
          });
        }

        if (tool.parameters) {
          if (tool.parameters.type !== 'object') {
            errors.push({ 
              field: `tools[${index}].parameters.type`, 
              message: 'Parameters type must be "object"', 
              severity: 'error' 
            });
          }
        }
      });
    }

    // Validate keywords
    if (!manifest.keywords || manifest.keywords.length === 0) {
      errors.push({ field: 'keywords', message: 'Keywords help with discoverability', severity: 'warning' });
    } else if (manifest.keywords.length > 10) {
      errors.push({ field: 'keywords', message: 'Too many keywords (max 10)', severity: 'warning' });
    }

    // Check for source file
    if (!existsSync(srcPath)) {
      errors.push({ 
        field: 'src/index.ts', 
        message: 'Source file not found at src/index.ts', 
        severity: 'warning' 
      });
    }

    // Check package.json consistency
    if (existsSync(packagePath)) {
      const pkg = JSON.parse(readFileSync(packagePath, 'utf-8'));
      
      if (pkg.name !== manifest.name) {
        errors.push({ 
          field: 'name', 
          message: `Name mismatch: package.json has "${pkg.name}"`, 
          severity: 'warning' 
        });
      }
      
      if (pkg.version !== manifest.version) {
        errors.push({ 
          field: 'version', 
          message: `Version mismatch: package.json has "${pkg.version}"`, 
          severity: 'warning' 
        });
      }
    }

    spinner.stop();

    // Display results
    const errorCount = errors.filter(e => e.severity === 'error').length;
    const warningCount = errors.filter(e => e.severity === 'warning').length;

    if (errors.length === 0) {
      output.success('Skill validation passed!');
      console.log(`\n  ${chalk.green('✓')} Manifest is valid`);
      console.log(`  ${chalk.green('✓')} All required fields present`);
      console.log(`  ${chalk.green('✓')} Tools properly configured\n`);
      return;
    }

    output.heading('Validation Results');
    console.log();

    // Show errors first
    const errorsOnly = errors.filter(e => e.severity === 'error');
    if (errorsOnly.length > 0) {
      console.log(chalk.red.bold('Errors:'));
      errorsOnly.forEach(err => {
        console.log(`  ${chalk.red('✗')} ${chalk.bold(err.field)}: ${err.message}`);
      });
      console.log();
    }

    // Show warnings
    const warnings = errors.filter(e => e.severity === 'warning');
    if (warnings.length > 0) {
      console.log(chalk.yellow.bold('Warnings:'));
      warnings.forEach(warn => {
        console.log(`  ${chalk.yellow('⚠')} ${chalk.bold(warn.field)}: ${warn.message}`);
      });
      console.log();
    }

    // Summary
    if (errorCount > 0) {
      output.error(`Validation failed: ${errorCount} error(s), ${warningCount} warning(s)`);
      process.exit(1);
    } else if (options.strict && warningCount > 0) {
      output.error(`Validation failed (strict mode): ${warningCount} warning(s)`);
      process.exit(1);
    } else {
      output.warn(`Validation passed with ${warningCount} warning(s)`);
    }
  });
