import { Command } from 'commander';
import ora from 'ora';
import { existsSync, mkdirSync, writeFileSync, readFileSync, unlinkSync } from 'fs';
import { join } from 'path';
import * as tar from 'tar';
import YAML from 'yaml';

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

export const installCommand = new Command('install')
  .description('Install a skill')
  .argument('[skill]', 'Skill name (e.g., @acme/jira-integration)')
  .option('-v, --version <version>', 'Specific version to install')
  .option('--save-dev', 'Save as dev dependency')
  .action(async (skillName, options) => {
    const cwd = process.cwd();
    const manifestPath = join(cwd, 'skillforge.yaml');
    const lockPath = join(cwd, 'skillforge.lock');
    const skillsDir = getSkillsDir();

    // If no skill specified, install from manifest
    if (!skillName) {
      if (!existsSync(manifestPath)) {
        output.error('No skillforge.yaml found. Run `skillforge init` first or specify a skill to install.');
        process.exit(1);
      }

      const spinner = ora('Installing skills from skillforge.yaml...').start();
      
      try {
        const manifestContent = readFileSync(manifestPath, 'utf-8');
        const manifest: SkillforgeManifest = YAML.parse(manifestContent);
        
        const allSkills = {
          ...(manifest.skills || {}),
          ...(manifest.devSkills || {}),
        };

        if (Object.keys(allSkills).length === 0) {
          spinner.info('No skills to install');
          return;
        }

        let installed = 0;
        for (const [name, version] of Object.entries(allSkills)) {
          spinner.text = `Installing ${name}@${version}...`;
          await installSingleSkill(name, version, skillsDir, lockPath);
          installed++;
        }

        spinner.succeed(`Installed ${installed} skill(s)`);
      } catch (error) {
        spinner.fail('Installation failed');
        output.error((error as Error).message);
        process.exit(1);
      }
      return;
    }

    const spinner = ora(`Installing ${skillName}...`).start();

    try {
      const version = options.version || 'latest';
      const installedVersion = await installSingleSkill(skillName, version, skillsDir, lockPath);
      
      // Update manifest if exists
      if (existsSync(manifestPath)) {
        const manifestContent = readFileSync(manifestPath, 'utf-8');
        const manifest: SkillforgeManifest = YAML.parse(manifestContent);
        
        if (options.saveDev) {
          manifest.devSkills = manifest.devSkills || {};
          manifest.devSkills[skillName] = `^${installedVersion}`;
        } else {
          manifest.skills = manifest.skills || {};
          manifest.skills[skillName] = `^${installedVersion}`;
        }
        
        writeFileSync(manifestPath, YAML.stringify(manifest));
      }

      spinner.succeed(`Installed ${skillName}@${installedVersion}`);

      // Show usage
      const shortName = skillName.split('/')[1];
      console.log(`
  ${output.formatInfo('Usage:')}

  import { ${toPascalCase(shortName)} } from '${skillName}';
  
  const agent = await copilot.createSession({
    skills: [${toPascalCase(shortName)}({ /* config */ })]
  });
`);
    } catch (error) {
      spinner.fail(`Failed to install ${skillName}`);
      output.error((error as Error).message);
      process.exit(1);
    }
  });

async function installSingleSkill(
  name: string,
  version: string,
  skillsDir: string,
  lockPath: string
): Promise<string> {
  // Load or create lock file
  let lockFile: LockFile = { version: '1', skills: {} };
  if (existsSync(lockPath)) {
    lockFile = JSON.parse(readFileSync(lockPath, 'utf-8'));
  }

  // Check if already installed with same version
  if (lockFile.skills[name] && version !== 'latest') {
    const locked = lockFile.skills[name];
    if (locked.version === version || (version.startsWith('^') && locked.version.startsWith(version.slice(1).split('.')[0]))) {
      return locked.version;
    }
  }

  const encodedName = encodeURIComponent(name);
  
  // Get skill info
  const skillInfo = await api.get<SkillInfo>(`/api/v1/skills/${encodedName}`);
  const targetVersion = version === 'latest' ? skillInfo.version : version;

  // Get download URL
  const downloadInfo = await api.get<DownloadResponse>(
    `/api/v1/skills/${encodedName}/${targetVersion}/download`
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
    version: targetVersion,
    resolved: downloadInfo.downloadUrl,
    integrity,
  };

  writeFileSync(lockPath, JSON.stringify(lockFile, null, 2));

  // Clean up tarball
  unlinkSync(tarPath);

  return targetVersion;
}

function toPascalCase(str: string): string {
  return str
    .split('-')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join('');
}
