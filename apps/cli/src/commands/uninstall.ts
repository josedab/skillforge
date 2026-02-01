import { Command } from 'commander';
import ora from 'ora';
import { existsSync, readFileSync, writeFileSync, rmSync } from 'fs';
import { join } from 'path';
import YAML from 'yaml';

import { output } from '../utils/output';
import { getSkillsDir } from '../utils/config';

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

export const uninstallCommand = new Command('uninstall')
  .alias('remove')
  .alias('rm')
  .description('Uninstall a skill')
  .argument('<skill>', 'Skill name to uninstall (e.g., @acme/my-skill)')
  .option('--save-dev', 'Remove from devSkills in manifest')
  .action(async (skillName, options) => {
    const cwd = process.cwd();
    const lockPath = join(cwd, 'skillforge.lock');
    const manifestPath = join(cwd, 'skillforge.yaml');
    const skillsDir = getSkillsDir();

    const spinner = ora(`Uninstalling ${skillName}...`).start();

    try {
      // Check if lock file exists
      if (!existsSync(lockPath)) {
        spinner.fail('No skillforge.lock found. No skills are installed.');
        process.exit(1);
      }

      const lockFile: LockFile = JSON.parse(readFileSync(lockPath, 'utf-8'));

      // Check if skill is installed
      if (!lockFile.skills[skillName]) {
        spinner.fail(`Skill "${skillName}" is not installed.`);
        process.exit(1);
      }

      const version = lockFile.skills[skillName].version;

      // Remove from lock file
      delete lockFile.skills[skillName];
      writeFileSync(lockPath, JSON.stringify(lockFile, null, 2));

      // Remove skill directory
      const skillDir = join(skillsDir, skillName.replace('@', '').replace('/', '-'));
      if (existsSync(skillDir)) {
        rmSync(skillDir, { recursive: true, force: true });
      }

      // Update manifest if exists
      if (existsSync(manifestPath)) {
        const manifestContent = readFileSync(manifestPath, 'utf-8');
        const manifest: SkillforgeManifest = YAML.parse(manifestContent);
        
        let removed = false;
        
        if (options.saveDev && manifest.devSkills && manifest.devSkills[skillName]) {
          delete manifest.devSkills[skillName];
          removed = true;
        } else if (manifest.skills && manifest.skills[skillName]) {
          delete manifest.skills[skillName];
          removed = true;
        } else if (manifest.devSkills && manifest.devSkills[skillName]) {
          delete manifest.devSkills[skillName];
          removed = true;
        }

        if (removed) {
          writeFileSync(manifestPath, YAML.stringify(manifest));
        }
      }

      spinner.succeed(`Uninstalled ${skillName}@${version}`);

      // Check for orphaned dependencies
      const remainingSkills = Object.keys(lockFile.skills);
      if (remainingSkills.length === 0) {
        output.info('All skills have been uninstalled.');
      } else {
        output.info(`${remainingSkills.length} skill(s) remaining.`);
      }

    } catch (error) {
      spinner.fail(`Failed to uninstall ${skillName}`);
      output.error((error as Error).message);
      process.exit(1);
    }
  });

export const cleanCommand = new Command('clean')
  .description('Remove unused skill files and clean cache')
  .option('--all', 'Remove all installed skills')
  .action(async (options) => {
    const cwd = process.cwd();
    const lockPath = join(cwd, 'skillforge.lock');
    const skillsDir = getSkillsDir();

    const spinner = ora('Cleaning...').start();

    try {
      if (options.all) {
        // Remove all skills
        if (existsSync(skillsDir)) {
          rmSync(skillsDir, { recursive: true, force: true });
        }
        
        if (existsSync(lockPath)) {
          const lockFile: LockFile = { version: '1', skills: {} };
          writeFileSync(lockPath, JSON.stringify(lockFile, null, 2));
        }

        spinner.succeed('Removed all installed skills');
        return;
      }

      // Clean orphaned directories
      if (!existsSync(lockPath)) {
        spinner.info('No lock file found. Nothing to clean.');
        return;
      }

      const lockFile: LockFile = JSON.parse(readFileSync(lockPath, 'utf-8'));
      const installedSkills = new Set(
        Object.keys(lockFile.skills).map(name => name.replace('@', '').replace('/', '-'))
      );

      if (!existsSync(skillsDir)) {
        spinner.info('Skills directory does not exist. Nothing to clean.');
        return;
      }

      const { readdirSync } = await import('fs');
      const skillDirs = readdirSync(skillsDir);
      let cleaned = 0;

      for (const dir of skillDirs) {
        if (!installedSkills.has(dir)) {
          rmSync(join(skillsDir, dir), { recursive: true, force: true });
          cleaned++;
        }
      }

      if (cleaned > 0) {
        spinner.succeed(`Cleaned ${cleaned} orphaned skill director${cleaned === 1 ? 'y' : 'ies'}`);
      } else {
        spinner.info('Nothing to clean');
      }

    } catch (error) {
      spinner.fail('Clean failed');
      output.error((error as Error).message);
      process.exit(1);
    }
  });

export const pruneCommand = new Command('prune')
  .description('Remove skills not listed in manifest')
  .option('--dry-run', 'Show what would be removed without removing')
  .action(async (options) => {
    const cwd = process.cwd();
    const lockPath = join(cwd, 'skillforge.lock');
    const manifestPath = join(cwd, 'skillforge.yaml');

    if (!existsSync(manifestPath)) {
      output.error('No skillforge.yaml found. Cannot prune without a manifest.');
      process.exit(1);
    }

    if (!existsSync(lockPath)) {
      output.info('No skills installed. Nothing to prune.');
      return;
    }

    const manifestContent = readFileSync(manifestPath, 'utf-8');
    const manifest: SkillforgeManifest = YAML.parse(manifestContent);
    const lockFile: LockFile = JSON.parse(readFileSync(lockPath, 'utf-8'));

    const manifestSkills = new Set([
      ...Object.keys(manifest.skills || {}),
      ...Object.keys(manifest.devSkills || {}),
    ]);

    const installedSkills = Object.keys(lockFile.skills);
    const toRemove = installedSkills.filter(name => !manifestSkills.has(name));

    if (toRemove.length === 0) {
      output.success('All installed skills are listed in manifest. Nothing to prune.');
      return;
    }

    if (options.dryRun) {
      output.heading('Would remove:');
      toRemove.forEach(name => console.log(`  - ${name}@${lockFile.skills[name].version}`));
      return;
    }

    const spinner = ora(`Pruning ${toRemove.length} skill(s)...`).start();

    for (const name of toRemove) {
      delete lockFile.skills[name];
      const skillDir = join(getSkillsDir(), name.replace('@', '').replace('/', '-'));
      if (existsSync(skillDir)) {
        rmSync(skillDir, { recursive: true, force: true });
      }
    }

    writeFileSync(lockPath, JSON.stringify(lockFile, null, 2));
    spinner.succeed(`Pruned ${toRemove.length} skill(s)`);
  });
