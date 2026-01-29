import { Command } from 'commander';
import ora from 'ora';
import { existsSync, readFileSync, readdirSync, statSync, unlinkSync } from 'fs';
import { join, relative } from 'path';
import { createHash } from 'crypto';
import * as tar from 'tar';
import YAML from 'yaml';

import { output } from '../utils/output';
import { isAuthenticated, getConfig } from '../utils/config';

interface Manifest {
  name: string;
  version: string;
  description: string;
  author: { name: string; email?: string };
  license: string;
  category?: string;
  pricing?: {
    type: string;
    price?: number;
    currency?: string;
    billing?: string;
  };
  copilot: {
    sdkVersion: string;
    mcpVersion?: string;
  };
  capabilities: string[];
  tools: Array<{
    name: string;
    description: string;
    parameters?: unknown;
  }>;
  dependencies?: Record<string, string>;
  keywords?: string[];
  repository?: string;
  documentation?: string;
}

interface PublishResponse {
  message: string;
  skillId: string;
  versionId: string;
  name: string;
  version: string;
  packageUrl: string;
}

export const publishCommand = new Command('publish')
  .description('Publish a skill to the marketplace')
  .option('--dry-run', 'Validate without publishing')
  .option('--tag <tag>', 'Publish with a specific tag', 'latest')
  .action(async (options) => {
    const cwd = process.cwd();
    const manifestPath = join(cwd, 'skillforge.yaml');

    // Check authentication
    if (!isAuthenticated()) {
      output.error('Not logged in. Run `skillforge login` first.');
      process.exit(1);
    }

    // Check manifest exists
    if (!existsSync(manifestPath)) {
      output.error('No skillforge.yaml found. Run `skillforge init` first.');
      process.exit(1);
    }

    const spinner = ora('Validating skill...').start();

    try {
      // Parse manifest
      const manifestContent = readFileSync(manifestPath, 'utf-8');
      const manifest: Manifest = YAML.parse(manifestContent);

      // Validate manifest
      validateManifest(manifest);
      spinner.text = 'Manifest validated';

      // Check for required files
      const distPath = join(cwd, 'dist');
      if (!existsSync(distPath)) {
        spinner.fail('dist/ directory not found. Run `npm run build` first.');
        process.exit(1);
      }

      // Create package tarball
      spinner.text = 'Creating package...';
      
      // Collect all files to include
      const filesToInclude: string[] = [];
      
      // Add dist files
      collectFiles(distPath, filesToInclude, cwd);
      
      // Add required/optional files
      const rootFiles = ['skillforge.yaml', 'README.md', 'LICENSE', 'package.json', 'CHANGELOG.md'];
      for (const file of rootFiles) {
        if (existsSync(join(cwd, file))) {
          filesToInclude.push(file);
        }
      }

      const tarballPath = join(cwd, `${manifest.name.replace('@', '').replace('/', '-')}-${manifest.version}.tgz`);
      
      await tar.c(
        {
          gzip: true,
          file: tarballPath,
          cwd,
          prefix: 'package',
        },
        filesToInclude
      );

      // Calculate checksum
      const fileBuffer = readFileSync(tarballPath);
      const checksum = createHash('sha256').update(fileBuffer).digest('hex');
      const fileSize = fileBuffer.length;

      if (options.dryRun) {
        spinner.succeed('Validation passed (dry run)');
        // Clean up tarball
        unlinkSync(tarballPath);
        
        console.log(`
  Package: ${manifest.name}@${manifest.version}
  Size: ${(fileSize / 1024).toFixed(2)} KB
  Checksum: sha256:${checksum}
  Files: ${filesToInclude.length} files
        `);
        return;
      }

      // Upload to registry using multipart form
      spinner.text = 'Publishing to registry...';

      const config = getConfig();
      const formData = new FormData();
      formData.append('file', new Blob([fileBuffer]), `${manifest.name.replace('@', '').replace('/', '-')}-${manifest.version}.tgz`);
      formData.append('changelog', manifest.description);

      const response = await fetch(`${config.apiUrl}/api/v1/skills/${encodeURIComponent(manifest.name)}/publish`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${config.authToken || config.apiKey}`,
        },
        body: formData,
      });

      // Clean up tarball
      unlinkSync(tarballPath);

      if (!response.ok) {
        const error = await response.json().catch(() => ({ message: 'Publish failed' })) as { message?: string; error?: { message?: string } };
        throw new Error(error.error?.message || error.message || 'Publish failed');
      }

      await response.json() as PublishResponse;

      spinner.succeed(`Published ${manifest.name}@${manifest.version}`);

      output.success(`
  🎉 Successfully published!
  
  View your skill at: https://skillforge.dev/skills/${encodeURIComponent(manifest.name)}
  
  Install with: skillforge install ${manifest.name}
`);

    } catch (error) {
      spinner.fail('Publish failed');
      output.error((error as Error).message);
      process.exit(1);
    }
  });

function collectFiles(dir: string, files: string[], baseDir: string): void {
  const entries = readdirSync(dir);
  for (const entry of entries) {
    const fullPath = join(dir, entry);
    const relativePath = relative(baseDir, fullPath);
    const stat = statSync(fullPath);
    
    if (stat.isDirectory()) {
      collectFiles(fullPath, files, baseDir);
    } else {
      files.push(relativePath);
    }
  }
}

function validateManifest(manifest: Manifest): void {
  const errors: string[] = [];

  if (!manifest.name || !/^@[\w-]+\/[\w-]+$/.test(manifest.name)) {
    errors.push('Invalid skill name. Must be in format @namespace/package-name');
  }

  if (!manifest.version || !/^\d+\.\d+\.\d+/.test(manifest.version)) {
    errors.push('Invalid version. Must be valid semver (e.g., 1.0.0)');
  }

  if (!manifest.description || manifest.description.length < 10) {
    errors.push('Description must be at least 10 characters');
  }

  if (!manifest.author?.name) {
    errors.push('Author name is required');
  }

  if (!manifest.copilot?.sdkVersion) {
    errors.push('copilot.sdkVersion is required');
  }

  if (!manifest.tools || manifest.tools.length === 0) {
    errors.push('At least one tool is required');
  }

  for (const tool of manifest.tools || []) {
    if (!tool.name || !/^[a-z][a-z0-9_]*$/.test(tool.name)) {
      errors.push(`Invalid tool name: ${tool.name}. Must be lowercase with underscores.`);
    }
    if (!tool.description) {
      errors.push(`Tool ${tool.name} must have a description`);
    }
  }

  if (errors.length > 0) {
    throw new Error(`Manifest validation failed:\n  - ${errors.join('\n  - ')}`);
  }
}
