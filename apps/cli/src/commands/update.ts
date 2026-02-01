import { Command } from 'commander';
import ora from 'ora';
import { existsSync, readFileSync, writeFileSync, mkdirSync, unlinkSync } from 'fs';
import { join } from 'path';
import * as tar from 'tar';
import YAML from 'yaml';
import chalk from 'chalk';

import { output } from '../utils/output';
import { api } from '../utils/api';
import { getSkillsDir } from '../utils/config';

interface SkillInfo {
  id: string;
  name: string;
  description: string;
  version: string;
  downloadUrl?: string;
  latestVersion?: {
    version: string;
    tools: Array<{ name: string; description: string }>;
  };
}

interface DownloadResponse {
  name: string;
  version: string;
  downloadUrl: string;
}

interface LockFile {
  version: string;
  skills: Record<string, {
    version: string;
    resolved: string;
    integrity: string;
  }>;
}

interface SkillforgeManifest {
  name: string;
  version: string;
  skills?: Record<string, string>;
  devSkills?: Record<string, string>;
}

interface UpdateResult {
  name: string;
  from: string;
  to: string;
  updated: boolean;
}

export const updateCommand = new Command('update')
  .alias('upgrade')
  .description('Update installed skills to their latest compatible versions')
  .argument('[skill]', 'Specific skill to update (updates all if not specified)')
  .option('--latest', 'Update to latest version, ignoring version ranges')
  .option('--dry-run', 'Show what would be updated without making changes')
  .action(async (skillName, options) => {
    const cwd = process.cwd();
    const lockPath = join(cwd, 'skillforge.lock');
    const manifestPath = join(cwd, 'skillforge.yaml');
    const skillsDir = getSkillsDir();

    if (!existsSync(lockPath)) {
      output.error('No skillforge.lock found. Run `skillforge install` first.');
      process.exit(1);
    }

    const lockFile: LockFile = JSON.parse(readFileSync(lockPath, 'utf-8'));
    const skills = Object.entries(lockFile.skills);

    if (skills.length === 0) {
      output.info('No skills installed to update.');
      return;
    }

    // Filter to specific skill if provided
    const skillsToUpdate = skillName 
      ? skills.filter(([name]) => name === skillName)
      : skills;

    if (skillsToUpdate.length === 0) {
      output.error(`Skill "${skillName}" is not installed.`);
      process.exit(1);
    }

    const spinner = ora('Checking for updates...').start();
    const results: UpdateResult[] = [];

    try {
      // Load manifest to get version constraints
      let manifest: SkillforgeManifest | null = null;
      if (existsSync(manifestPath)) {
        manifest = YAML.parse(readFileSync(manifestPath, 'utf-8'));
      }

      for (const [name, info] of skillsToUpdate) {
        spinner.text = `Checking ${name}...`;
        
        try {
          const encodedName = encodeURIComponent(name);
          const skillInfo = await api.get<SkillInfo>(`/api/v1/skills/${encodedName}`);
          const latestVersion = skillInfo.version;

          // Determine target version
          let targetVersion = latestVersion;
          
          if (!options.latest && manifest) {
            // Check version constraint in manifest
            const constraint = 
              manifest.skills?.[name] || 
              manifest.devSkills?.[name];
            
            if (constraint) {
              // For semver range constraints, get latest compatible
              // Simplified: if using ^, allow minor/patch updates
              if (constraint.startsWith('^')) {
                const majorVersion = constraint.slice(1).split('.')[0];
                if (!latestVersion.startsWith(majorVersion)) {
                  // Major version mismatch, try to find compatible version
                  targetVersion = info.version; // Stay on current
                }
              }
            }
          }

          const hasUpdate = compareVersions(info.version, targetVersion) < 0;
          
          results.push({
            name,
            from: info.version,
            to: targetVersion,
            updated: hasUpdate,
          });

          if (hasUpdate && !options.dryRun) {
            spinner.text = `Updating ${name} to ${targetVersion}...`;
            await updateSingleSkill(name, targetVersion, skillsDir, lockPath, lockFile);
          }
        } catch (error) {
          output.warn(`Could not check ${name}: ${(error as Error).message}`);
          results.push({
            name,
            from: info.version,
            to: info.version,
            updated: false,
          });
        }
      }

      spinner.stop();

      // Display results
      const updatedCount = results.filter(r => r.updated).length;
      const upToDateCount = results.filter(r => !r.updated).length;

      if (options.dryRun) {
        output.heading('Update Preview (--dry-run)');
      } else {
        output.heading('Update Summary');
      }

      const rows = [['Skill', 'Current', 'Latest', 'Status']];
      
      for (const result of results) {
        const status = result.updated
          ? options.dryRun 
            ? chalk.yellow('would update')
            : chalk.green('updated')
          : chalk.gray('up to date');
        
        rows.push([
          result.name,
          result.from,
          result.to,
          status,
        ]);
      }

      output.table(rows);

      if (options.dryRun) {
        if (updatedCount > 0) {
          console.log(`\n${chalk.yellow('→')} Run without --dry-run to apply ${updatedCount} update(s)`);
        } else {
          output.success('All skills are up to date!');
        }
      } else {
        if (updatedCount > 0) {
          output.success(`Updated ${updatedCount} skill(s)`);
        }
        if (upToDateCount > 0 && updatedCount > 0) {
          output.info(`${upToDateCount} skill(s) already up to date`);
        } else if (upToDateCount > 0 && updatedCount === 0) {
          output.success('All skills are already up to date!');
        }
      }
    } catch (error) {
      spinner.fail('Update check failed');
      output.error((error as Error).message);
      process.exit(1);
    }
  });

async function updateSingleSkill(
  name: string,
  version: string,
  skillsDir: string,
  lockPath: string,
  lockFile: LockFile
): Promise<void> {
  const encodedName = encodeURIComponent(name);
  
  // Get download URL
  const downloadInfo = await api.get<DownloadResponse>(
    `/api/v1/skills/${encodedName}/${version}/download`
  );

  // Create skills directory
  if (!existsSync(skillsDir)) {
    mkdirSync(skillsDir, { recursive: true });
  }

  // Download package
  const packageBuffer = await api.download(downloadInfo.downloadUrl);
  
  // Extract to skills directory
  const skillDir = join(skillsDir, name.replace('@', '').replace('/', '-'));
  if (!existsSync(skillDir)) {
    mkdirSync(skillDir, { recursive: true });
  }

  // Write package tarball
  const tarPath = join(skillDir, 'package.tgz');
  writeFileSync(tarPath, packageBuffer);

  // Extract tarball
  await tar.x({
    file: tarPath,
    cwd: skillDir,
    strip: 1,
  });

  // Calculate integrity
  const { createHash } = await import('crypto');
  const integrity = 'sha256-' + createHash('sha256').update(packageBuffer).digest('base64').slice(0, 43);

  // Update lock file
  lockFile.skills[name] = {
    version,
    resolved: downloadInfo.downloadUrl,
    integrity,
  };

  writeFileSync(lockPath, JSON.stringify(lockFile, null, 2));

  // Clean up tarball
  unlinkSync(tarPath);
}

function compareVersions(v1: string, v2: string): number {
  const parts1 = v1.split('.').map(Number);
  const parts2 = v2.split('.').map(Number);
  
  for (let i = 0; i < Math.max(parts1.length, parts2.length); i++) {
    const p1 = parts1[i] || 0;
    const p2 = parts2[i] || 0;
    
    if (p1 < p2) return -1;
    if (p1 > p2) return 1;
  }
  
  return 0;
}
