import * as tar from 'tar';
import { Readable } from 'stream';
import { createHash } from 'crypto';
import * as YAML from 'yaml';

import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';

import {
  manifestSchema,
  type SkillManifest,
  type PackageContents,
  type ValidationResult,
  type ValidationError,
  type ValidationWarning,
} from './types';

const logger = createChildLogger('package-extractor');

const MAX_PACKAGE_SIZE = 50 * 1024 * 1024; // 50MB
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB per file
const REQUIRED_FILES = ['skillforge.yaml'];
const ALLOWED_EXTENSIONS = ['.js', '.ts', '.json', '.yaml', '.yml', '.md', '.txt', '.mjs', '.cjs'];

export async function extractPackage(buffer: Buffer): Promise<PackageContents> {
  logger.info({ size: buffer.length }, 'Extracting package');

  if (buffer.length > MAX_PACKAGE_SIZE) {
    throw Errors.validation('Package exceeds maximum size of 50MB');
  }

  const files = new Map<string, string>();
  let manifest: SkillManifest | null = null;
  let readme: string | undefined;
  let changelog: string | undefined;

  try {
    const stream = Readable.from(buffer);
    
    await new Promise<void>((resolve, reject) => {
      const parser = new tar.Parse({
        onentry: async (entry) => {
          const path = entry.path.replace(/^package\//, '');
          
          if (entry.type !== 'File') {
            entry.resume();
            return;
          }

          if (entry.size && entry.size > MAX_FILE_SIZE) {
            logger.warn({ path, size: entry.size }, 'Skipping large file');
            entry.resume();
            return;
          }

          const chunks: Buffer[] = [];
          for await (const chunk of entry) {
            chunks.push(chunk as Buffer);
          }
          const content = Buffer.concat(chunks).toString('utf-8');

          if (path === 'skillforge.yaml' || path === 'skillforge.yml') {
            try {
              const parsed = YAML.parse(content);
              manifest = manifestSchema.parse(parsed);
            } catch (e) {
              logger.error({ error: e }, 'Failed to parse manifest');
              reject(Errors.validation('Invalid skillforge.yaml: ' + (e as Error).message));
              return;
            }
          } else if (path.toLowerCase() === 'readme.md') {
            readme = content;
          } else if (path.toLowerCase() === 'changelog.md') {
            changelog = content;
          }

          files.set(path, content);
        },
      });

      (parser as NodeJS.EventEmitter).on('end', resolve);
      (parser as NodeJS.EventEmitter).on('error', reject);
      stream.pipe(parser);
    });
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode) {
      throw error;
    }
    logger.error({ error }, 'Failed to extract package');
    throw Errors.validation('Invalid package format: must be a valid tar.gz archive');
  }

  if (!manifest) {
    throw Errors.validation('Package must contain a skillforge.yaml file');
  }

  const { name, version } = manifest;
  logger.info({ 
    name, 
    version, 
    fileCount: files.size 
  }, 'Package extracted');

  return { manifest, files, readme, changelog };
}

export function calculateChecksum(buffer: Buffer): string {
  return 'sha256:' + createHash('sha256').update(buffer).digest('hex');
}

export function validatePackage(contents: PackageContents): ValidationResult {
  const errors: ValidationError[] = [];
  const warnings: ValidationWarning[] = [];

  // Check required files
  for (const required of REQUIRED_FILES) {
    if (!contents.files.has(required) && !contents.files.has(required.replace('.yaml', '.yml'))) {
      errors.push({
        code: 'MISSING_REQUIRED_FILE',
        message: `Package must contain ${required}`,
        path: required,
      });
    }
  }

  // Check for entry point
  const hasEntryPoint = contents.files.has('dist/index.js') || 
                       contents.files.has('src/index.ts') ||
                       contents.files.has('index.js');
  if (!hasEntryPoint) {
    warnings.push({
      code: 'MISSING_ENTRY_POINT',
      message: 'No entry point found (dist/index.js, src/index.ts, or index.js)',
    });
  }

  // Check for README
  if (!contents.readme) {
    warnings.push({
      code: 'MISSING_README',
      message: 'Package should include a README.md',
    });
  }

  // Check file extensions
  for (const [path] of contents.files) {
    const ext = path.substring(path.lastIndexOf('.'));
    if (!ALLOWED_EXTENSIONS.includes(ext) && !path.includes('skillforge.')) {
      warnings.push({
        code: 'UNUSUAL_FILE_TYPE',
        message: `Unusual file type: ${ext}`,
        path,
      });
    }
  }

  // Check manifest details
  const { manifest } = contents;

  if (manifest.tools.length === 0) {
    errors.push({
      code: 'NO_TOOLS',
      message: 'Skill must define at least one tool',
    });
  }

  for (const tool of manifest.tools) {
    if (tool.description.length < 10) {
      warnings.push({
        code: 'SHORT_TOOL_DESCRIPTION',
        message: `Tool "${tool.name}" has a short description`,
        path: `tools.${tool.name}.description`,
      });
    }
  }

  if (!manifest.keywords || manifest.keywords.length === 0) {
    warnings.push({
      code: 'NO_KEYWORDS',
      message: 'Adding keywords helps users discover your skill',
    });
  }

  if (manifest.pricing?.type !== 'FREE' && !manifest.license) {
    warnings.push({
      code: 'PAID_WITHOUT_LICENSE',
      message: 'Paid skills should specify a license',
    });
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

export function parseSkillName(name: string): { namespace: string; packageName: string } {
  const match = name.match(/^@([\w-]+)\/([\w-]+)$/);
  if (!match) {
    throw Errors.validation('Invalid skill name format. Must be @namespace/package-name');
  }
  return { namespace: match[1], packageName: match[2] };
}
